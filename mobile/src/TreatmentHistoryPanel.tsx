import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { apiRequest } from './api'

type ChangeType = 'CONTINUED' | 'ADDED' | 'REPLACED' | 'DOSE_INCREASED' | 'DOSE_REDUCED' | 'STOPPED'

interface TreatmentMedication {
  id: string
  name: string
  strength?: string | null
  dosage?: string | null
  changeType: ChangeType
  previousName?: string | null
  previousDosage?: string | null
}

interface TreatmentVisit {
  id: string
  visitedAt: string
  clinic?: string | null
  clinician?: string | null
  systolic?: number | null
  diastolic?: number | null
  note?: string | null
  medications: TreatmentMedication[]
}

interface MedicationDraft {
  name: string
  strength: string
  dosage: string
  changeType: ChangeType
  previousName: string
  previousDosage: string
}

const changeOptions: { value: ChangeType; label: string }[] = [
  { value: 'CONTINUED', label: 'Tetap digunakan' },
  { value: 'ADDED', label: 'Obat ditambahkan' },
  { value: 'REPLACED', label: 'Diganti' },
  { value: 'DOSE_INCREASED', label: 'Dosis dinaikkan' },
  { value: 'DOSE_REDUCED', label: 'Dosis dikurangi' },
  { value: 'STOPPED', label: 'Dihentikan' },
]

function localDateTimeValue(): string {
  const now = new Date()
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset())
  return now.toISOString().slice(0, 16)
}

function formatVisitDate(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Tanggal tidak valid'
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

export default function TreatmentHistoryPanel() {
  const [visits, setVisits] = useState<TreatmentVisit[] | null>(null)
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [visitedAt, setVisitedAt] = useState(localDateTimeValue)
  const [clinic, setClinic] = useState('')
  const [clinician, setClinician] = useState('')
  const [systolic, setSystolic] = useState('')
  const [diastolic, setDiastolic] = useState('')
  const [note, setNote] = useState('')
  const [medications, setMedications] = useState<MedicationDraft[]>([])
  const [error, setError] = useState('')

  const loadVisits = useCallback(async () => {
    const result = await apiRequest<TreatmentVisit[]>('/treatment-visits')
    if (!Array.isArray(result)) throw new Error('Format riwayat kunjungan tidak valid.')
    return result
  }, [])

  useEffect(() => {
    let active = true
    void loadVisits().then(
      (result) => {
        if (!active) return
        setVisits(result)
        setError('')
      },
      (caught: unknown) => {
        if (!active) return
        setError(caught instanceof Error ? caught.message : 'Riwayat kunjungan belum dapat dimuat.')
      },
    )
    return () => { active = false }
  }, [loadVisits])

  const refreshVisits = async () => {
    try {
      setVisits(await loadVisits())
      setError('')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Riwayat kunjungan belum dapat dimuat.')
    }
  }

  const resetForm = () => {
    setVisitedAt(localDateTimeValue())
    setClinic('')
    setClinician('')
    setSystolic('')
    setDiastolic('')
    setNote('')
    setMedications([])
    setError('')
  }

  const updateMedication = (index: number, patch: Partial<MedicationDraft>) => {
    setMedications((current) => current.map((medication, position) =>
      position === index ? { ...medication, ...patch } : medication))
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    if (Boolean(systolic) !== Boolean(diastolic)) {
      setError('Isi tekanan sistolik dan diastolik bersama-sama.')
      return
    }
    if (medications.some((medication) => !medication.name.trim())) {
      setError('Isi nama obat atau hapus baris obat yang kosong.')
      return
    }
    if (medications.some((medication) =>
      medication.changeType === 'REPLACED' && !medication.previousName.trim())) {
      setError('Isi nama obat sebelumnya untuk obat yang diganti.')
      return
    }
    if (medications.some((medication) =>
      (medication.changeType === 'DOSE_INCREASED' || medication.changeType === 'DOSE_REDUCED') &&
      !medication.previousDosage.trim())) {
      setError('Isi dosis sebelumnya untuk mencatat perubahan dosis.')
      return
    }

    setSaving(true)
    try {
      await apiRequest('/treatment-visits', {
        method: 'POST',
        body: JSON.stringify({
          visitedAt: new Date(visitedAt).toISOString(),
          ...(clinic.trim() ? { clinic: clinic.trim() } : {}),
          ...(clinician.trim() ? { clinician: clinician.trim() } : {}),
          ...(systolic && diastolic
            ? { systolic: Number(systolic), diastolic: Number(diastolic) }
            : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
          medications: medications.map((medication) => ({
            name: medication.name.trim(),
            ...(medication.strength.trim() ? { strength: medication.strength.trim() } : {}),
            ...(medication.dosage.trim() ? { dosage: medication.dosage.trim() } : {}),
            changeType: medication.changeType,
            ...(medication.previousName.trim() ? { previousName: medication.previousName.trim() } : {}),
            ...(medication.previousDosage.trim() ? { previousDosage: medication.previousDosage.trim() } : {}),
          })),
        }),
      })
      setShowForm(false)
      resetForm()
      await refreshVisits()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Catatan kunjungan belum dapat disimpan.')
    } finally {
      setSaving(false)
    }
  }

  const deleteVisit = async (visitId: string) => {
    if (!window.confirm('Hapus catatan kunjungan ini?')) return
    setDeletingId(visitId)
    setError('')
    try {
      await apiRequest(`/treatment-visits/${encodeURIComponent(visitId)}`, { method: 'DELETE' })
      await refreshVisits()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Catatan kunjungan belum dapat dihapus.')
    } finally {
      setDeletingId('')
    }
  }

  return (
    <section className="treatment-history" aria-label="Riwayat kunjungan berobat">
      <div className="treatment-history-heading">
        <div>
          <h2>Catatan kunjungan</h2>
          <p>Rekam hasil pemeriksaan dan obat sesuai catatan dari tenaga kesehatan.</p>
        </div>
        <button type="button" className="button button-dark treatment-add-button" onClick={() => {
          if (!showForm) resetForm()
          setShowForm((shown) => !shown)
        }}>{showForm ? 'Tutup' : '+ Catat kunjungan'}</button>
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}

      {showForm && (
        <form className="card treatment-visit-form" onSubmit={(event) => void submit(event)}>
          <h3>Kunjungan baru</h3>
          <label className="field-label">Tanggal dan waktu<input required type="datetime-local" value={visitedAt} onChange={(event) => setVisitedAt(event.target.value)} /></label>
          <div className="treatment-form-grid">
            <label className="field-label">Klinik atau fasilitas (opsional)<input value={clinic} onChange={(event) => setClinic(event.target.value)} placeholder="Nama fasilitas" /></label>
            <label className="field-label">Dokter atau tenaga kesehatan (opsional)<input value={clinician} onChange={(event) => setClinician(event.target.value)} placeholder="Nama tenaga kesehatan" /></label>
          </div>
          <fieldset className="treatment-bp-fields">
            <legend>Tekanan darah saat kunjungan (opsional)</legend>
            <label className="field-label">Sistolik<input type="number" min="50" max="300" inputMode="numeric" value={systolic} onChange={(event) => setSystolic(event.target.value)} placeholder="mmHg" /></label>
            <label className="field-label">Diastolik<input type="number" min="30" max="200" inputMode="numeric" value={diastolic} onChange={(event) => setDiastolic(event.target.value)} placeholder="mmHg" /></label>
          </fieldset>
          <label className="field-label">Catatan pemeriksaan (opsional)<textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} maxLength={2000} placeholder="Catatan sesuai penjelasan tenaga kesehatan" /></label>

          <div className="treatment-medication-heading">
            <div>
              <h3>Obat dari kunjungan ini</h3>
              <p>Catat nama dan dosis persis seperti resep atau etiket.</p>
            </div>
            <button type="button" className="text-link" onClick={() => setMedications((current) => [
              ...current,
              { name: '', strength: '', dosage: '', changeType: 'CONTINUED', previousName: '', previousDosage: '' },
            ])}>+ Tambah obat</button>
          </div>
          {medications.map((medication, index) => (
            <fieldset className="treatment-medication-entry" key={index}>
              <legend>Obat {index + 1}</legend>
              <button type="button" className="text-link treatment-remove-medication" onClick={() => setMedications((current) => current.filter((_, position) => position !== index))}>Hapus</button>
              <label className="field-label">Nama obat<input required value={medication.name} onChange={(event) => updateMedication(index, { name: event.target.value })} /></label>
              <div className="treatment-form-grid">
                <label className="field-label">Kekuatan (opsional)<input value={medication.strength} onChange={(event) => updateMedication(index, { strength: event.target.value })} placeholder="Contoh: 5 mg" /></label>
                <label className="field-label">Dosis/jadwal (opsional)<input value={medication.dosage} onChange={(event) => updateMedication(index, { dosage: event.target.value })} placeholder="Sesuai resep" /></label>
              </div>
              <label className="field-label">Perubahan obat
                <select value={medication.changeType} onChange={(event) => updateMedication(index, { changeType: event.target.value as ChangeType })}>
                  {changeOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
                </select>
              </label>
              {medication.changeType === 'REPLACED' && (
                <label className="field-label">Nama obat sebelumnya<input required value={medication.previousName} onChange={(event) => updateMedication(index, { previousName: event.target.value })} /></label>
              )}
              {(medication.changeType === 'DOSE_INCREASED' || medication.changeType === 'DOSE_REDUCED') && (
                <label className="field-label">Dosis sebelumnya<input required value={medication.previousDosage} onChange={(event) => updateMedication(index, { previousDosage: event.target.value })} /></label>
              )}
            </fieldset>
          ))}
          <p className="treatment-form-note">Catatan ini membantu mengingat riwayat resep. Jangan mengubah obat atau dosis berdasarkan aplikasi.</p>
          <button type="submit" className="button button-primary" disabled={saving}>{saving ? 'Menyimpan…' : 'Simpan kunjungan'}</button>
        </form>
      )}

      {visits === null && !error ? (
        <section className="card history-loading" role="status">Memuat riwayat kunjungan…</section>
      ) : visits?.length ? (
        <div className="treatment-visit-list">
          {visits.map((visit) => (
            <article className="card treatment-visit-card" key={visit.id}>
              <header className="treatment-visit-header">
                <div>
                  <time>{formatVisitDate(visit.visitedAt)}</time>
                  <h3>{visit.clinic || 'Kunjungan berobat'}</h3>
                  {visit.clinician && <p>{visit.clinician}</p>}
                </div>
                <button type="button" className="text-link treatment-delete" disabled={deletingId === visit.id} onClick={() => void deleteVisit(visit.id)}>{deletingId === visit.id ? 'Menghapus…' : 'Hapus'}</button>
              </header>
              {typeof visit.systolic === 'number' && typeof visit.diastolic === 'number' && (
                <p className="treatment-visit-reading"><span>Tekanan darah</span><strong>{visit.systolic}/{visit.diastolic}<small> mmHg</small></strong></p>
              )}
              {visit.note && <p className="treatment-visit-note">{visit.note}</p>}
              {visit.medications.length > 0 && (
                <div className="treatment-visit-meds">
                  <h4>Obat yang dicatat</h4>
                  {visit.medications.map((medication) => (
                    <div className="treatment-visit-med" key={medication.id}>
                      <div>
                        <strong>{medication.name}</strong>
                        {(medication.strength || medication.dosage) && <span>{[medication.strength, medication.dosage].filter(Boolean).join(' · ')}</span>}
                        {(medication.previousName || medication.previousDosage) && (
                          <small>Sebelumnya: {[medication.previousName, medication.previousDosage].filter(Boolean).join(' · ')}</small>
                        )}
                      </div>
                      <span className={`treatment-change treatment-change-${medication.changeType.toLowerCase().replaceAll('_', '-')}`}>
                        {changeOptions.find((option) => option.value === medication.changeType)?.label ?? medication.changeType}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </article>
          ))}
        </div>
      ) : (
        <section className="card treatment-history-empty">
          <h3>Belum ada riwayat kunjungan</h3>
          <p>Simpan catatan setelah berobat agar hasil pemeriksaan dan perubahan obat mudah dilihat lagi.</p>
          {!showForm && <button type="button" className="button button-outline" onClick={() => { resetForm(); setShowForm(true) }}>Catat kunjungan pertama</button>}
        </section>
      )}
    </section>
  )
}
