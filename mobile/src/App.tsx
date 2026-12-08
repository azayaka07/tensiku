import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { App as CapacitorApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { apiRequest, getTokens, restoreTokens, saveTokens, type TokenPair } from './api'
import drugInfo from './content/drug-info.json'
import hypertensionInfo from './content/hypertension-education.json'
import TreatmentHistoryPanel from './TreatmentHistoryPanel'
import {
  cancelMedicationReminders,
  requestReminderPermissions,
  scheduleMedicationReminders,
} from './notifications'
import type { PluginListenerHandle } from '@capacitor/core'
import './App.css'

type Screen = 'home' | 'record' | 'meds' | 'info' | 'history' | 'profile' | 'auth' | 'add-medication' | 'danger'
type Range = '7d' | '30d' | '3m'
type UnknownRecord = Record<string, unknown>

interface BloodPressureRecord extends UnknownRecord {
  id?: string
  systolic?: number
  diastolic?: number
  pulse?: number
  hasSevereSymptoms?: boolean
  measuredAt?: string
  createdAt?: string
  category?: string
}

function scheduledDate(value: string | undefined): string {
  const date = new Date()
  const match = value?.match(/^(\d{2}):(\d{2})$/)
  if (!match) return date.toISOString()
  date.setUTCHours(Number(match[1]), Number(match[2]), 0, 0)
  return date.toISOString()
}

interface Medication extends UnknownRecord {
  id?: string
  name?: string
  strength?: string
  frequency?: string
  times?: string[]
  schedule?: string[]
  active?: boolean
}

interface UserProfile extends UnknownRecord {
  id?: string
  name?: string
  email?: string
  whatsapp?: string | null
  birthYear?: number
  gender?: string
}

interface HomeData extends UnknownRecord {
  latestRecord?: BloodPressureRecord | null
  latestBloodPressure?: BloodPressureRecord | null
  medicationsToday?: unknown[]
  todayMedications?: unknown[]
  adherence?: number | { percentage?: number }
  tips?: string | string[]
}

interface SummaryData extends UnknownRecord {
  average?: { systolic?: number; diastolic?: number } | BloodPressureRecord
  highest?: BloodPressureRecord
  points?: BloodPressureRecord[]
  records?: BloodPressureRecord[]
}

const navItems: { screen: Screen; label: string; icon: 'home' | 'record' | 'meds' | 'education' }[] = [
  { screen: 'home', label: 'Beranda', icon: 'home' },
  { screen: 'record', label: 'Catat', icon: 'record' },
  { screen: 'meds', label: 'Obat', icon: 'meds' },
  { screen: 'info', label: 'Edukasi', icon: 'education' },
]

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null
}

function recordsFrom(value: unknown): UnknownRecord[] {
  if (Array.isArray(value)) return value.filter(isRecord)
  if (isRecord(value)) {
    for (const key of ['data', 'items', 'records', 'medications', 'logs']) {
      if (Array.isArray(value[key])) return (value[key] as unknown[]).filter(isRecord)
    }
  }
  return []
}

function displayName(profile: UserProfile | null): string {
  return profile?.name?.trim() || 'Teman Tensi'
}

function dateLabel(date: Date): string {
  return new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long' }).format(date)
}

function timeFrom(value: unknown): string {
  if (typeof value !== 'string') return 'Jadwal belum tersedia'
  if (/^\d{2}:\d{2}/.test(value)) return value.slice(0, 5)
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
}

function historyDateTime(value: string | undefined): string {
  if (!value) return 'Waktu tidak tersedia'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Waktu tidak tersedia'
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function historyShortDate(value: string | undefined): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' }).format(date)
}

function bpCategoryClass(category: string | undefined): string {
  const value = category?.toLowerCase() ?? ''
  if (value.includes('bahaya') || value.includes('danger')) return 'category-danger'
  if (value.includes('tinggi') || value.includes('hipertensi')) return 'category-high'
  return 'category-normal'
}

function bpRangeIndex(category: string | undefined): number | null {
  switch (category?.toUpperCase()) {
    case 'NORMAL':
      return 0
    case 'NORMAL_TINGGI':
      return 1
    case 'HIPERTENSI':
      return 2
    case 'BAHAYA':
      return 3
    default:
      return null
  }
}

function bpCategoryLabel(category: string | undefined): string {
  switch (category?.toUpperCase()) {
    case 'NORMAL':
      return 'Normal'
    case 'NORMAL_TINGGI':
      return 'Normal tinggi'
    case 'HIPERTENSI':
      return 'Hipertensi'
    case 'BAHAYA':
      return 'Bahaya'
    default:
      return category || 'Kategori tidak tersedia'
  }
}

function App() {
  const [now] = useState(() => new Date())
  const [screen, setScreen] = useState<Screen>('auth')
  const [authenticated, setAuthenticated] = useState(false)
  const [authReady, setAuthReady] = useState(false)
  const [remindersEnabled, setRemindersEnabled] = useState(
    () => window.localStorage.getItem('tensiku-reminders-enabled') === 'true',
  )
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [home, setHome] = useState<HomeData | null>(null)
  const [medications, setMedications] = useState<Medication[]>([])
  const [records, setRecords] = useState<BloodPressureRecord[]>([])
  const [summary, setSummary] = useState<SummaryData | null>(null)
  const [adherence, setAdherence] = useState<number | null>(null)
  const [range, setRange] = useState<Range>('7d')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [dangerRecord, setDangerRecord] = useState<BloodPressureRecord | null>(null)
  const [editingMedication, setEditingMedication] = useState<Medication | null>(null)
  const [privacyOpen, setPrivacyOpen] = useState(false)

  const loadHome = useCallback(async () => {
    if (!getTokens()) return
    setLoading(true)
    setError('')
    try {
      const [homeResult, medicationResult, adherenceResult] = await Promise.all([
        apiRequest<HomeData>('/home'),
        apiRequest<unknown>('/medications'),
        apiRequest<UnknownRecord>('/medication-logs/adherence?range=7d'),
      ])
      setHome(homeResult)
      const currentMedications = recordsFrom(medicationResult) as Medication[]
      setMedications(currentMedications)
      const value = typeof adherenceResult.percentage === 'number'
        ? adherenceResult.percentage
        : typeof adherenceResult.adherence === 'number'
          ? adherenceResult.adherence
          : null
      setAdherence(value)
      if (remindersEnabled && Capacitor.getPlatform() === 'android') {
        const result = await scheduleMedicationReminders(
          currentMedications.filter(
            (medication): medication is Medication & { id: string; times: string[]; active: boolean } =>
              typeof medication.id === 'string' &&
              Array.isArray(medication.times) &&
              typeof medication.active === 'boolean',
          ),
        )
        if (result === 'permission-required') {
          setError('Izin notifikasi belum aktif. Aktifkan kembali dari Profil.')
        } else if (result === 'inexact') {
          setError('Pengingat aktif, tetapi izin alarm tepat waktu belum diberikan.')
        }
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Beranda belum dapat dimuat.')
      if (!getTokens()) setAuthenticated(false)
    } finally {
      setLoading(false)
    }
  }, [remindersEnabled])

  const loadHistory = useCallback(async (selectedRange: Range) => {
    if (!getTokens()) {
      setRecords([])
      setSummary(null)
      return
    }
    setLoading(true)
    setError('')
    try {
      const now = new Date()
      const from = new Date(now)
      if (selectedRange === '7d') from.setDate(now.getDate() - 7)
      else if (selectedRange === '30d') from.setDate(now.getDate() - 30)
      else from.setMonth(now.getMonth() - 3)
      const [historyResult, summaryResult] = await Promise.all([
        apiRequest<unknown>(`/bp-records?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(now.toISOString())}`),
        apiRequest<SummaryData>(`/bp-records/summary?range=${selectedRange}`),
      ])
      setRecords(recordsFrom(historyResult) as BloodPressureRecord[])
      setSummary(summaryResult)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Riwayat belum dapat dimuat.')
      if (!getTokens()) setAuthenticated(false)
    } finally {
      setLoading(false)
    }
  }, [])

  const loadProfile = useCallback(async () => {
    if (!getTokens()) return
    setLoading(true)
    setError('')
    try {
      const result = await apiRequest<UserProfile>('/me')
      setProfile(result)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Profil belum dapat dimuat.')
      if (!getTokens()) setAuthenticated(false)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    void restoreTokens()
      .then((restoredTokens) => {
        if (!active) return
        setAuthenticated(Boolean(restoredTokens))
        setScreen(restoredTokens ? 'home' : 'auth')
        setAuthReady(true)
      })
      .catch((caught: unknown) => {
        if (!active) return
        setError(caught instanceof Error ? caught.message : 'Sesi aman belum dapat dipulihkan.')
        setScreen('auth')
        setAuthReady(true)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (authReady && authenticated) void loadHome()
  }, [authReady, authenticated, loadHome])

  useEffect(() => {
    if (screen === 'history') void loadHistory(range)
    if (screen === 'profile') void loadProfile()
    if (screen === 'meds' && authenticated) {
      setLoading(true)
      apiRequest<unknown>('/medications')
        .then((result) => setMedications(recordsFrom(result) as Medication[]))
        .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : 'Daftar obat belum dapat dimuat.'))
        .finally(() => setLoading(false))
    }
  }, [screen, range, authenticated, loadHistory, loadProfile])

  const resetNotices = () => {
    setError('')
    setSuccess('')
  }

  const onAuthenticated = async (
    tokens: TokenPair,
    user: UserProfile | undefined,
    rememberSession: boolean,
  ): Promise<void> => {
    await saveTokens(tokens, rememberSession)
    setAuthenticated(true)
    setAuthReady(true)
    if (user) setProfile(user)
    setScreen('home')
    setSuccess('Berhasil masuk. Selamat datang kembali.')
    void loadHome()
  }

  const logout = async (): Promise<void> => {
    try {
      await saveTokens(null)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Sesi aman belum dapat dihapus dari perangkat.')
      return
    }
    try {
      await cancelMedicationReminders()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Pengingat lokal belum dapat dibatalkan.')
    }
    setAuthenticated(false)
    setHome(null)
    setProfile(null)
    setMedications([])
    setRecords([])
    setScreen('auth')
    setSuccess('Anda sudah keluar dari akun.')
  }

  const toggleReminders = async (enabled: boolean): Promise<void> => {
    if (Capacitor.getPlatform() !== 'android') {
      setError('Alarm pengingat tersedia saat TensiKu dipasang sebagai aplikasi Android.')
      return
    }
    if (enabled) {
      const confirmed = window.confirm(
        'TensiKu akan membuat pengingat lokal dari jadwal obat yang Anda atur. Android mungkin meminta izin notifikasi dan alarm tepat waktu. Nama obat tidak ditampilkan pada notifikasi.',
      )
      if (!confirmed) return
      try {
        const permissions = await requestReminderPermissions()
        if (!permissions.notificationsGranted) {
          setError('Izin notifikasi belum diberikan. Pengingat belum diaktifkan.')
          return
        }
        setRemindersEnabled(true)
        window.localStorage.setItem('tensiku-reminders-enabled', 'true')
        const result = await scheduleMedicationReminders(
          medications.filter(
            (medication): medication is Medication & { id: string; times: string[]; active: boolean } =>
              typeof medication.id === 'string' &&
              Array.isArray(medication.times) &&
              typeof medication.active === 'boolean',
          ),
        )
        if (result === 'permission-required') {
          setRemindersEnabled(false)
          window.localStorage.removeItem('tensiku-reminders-enabled')
          setError('Izin notifikasi belum aktif. Pengingat belum dapat dijadwalkan.')
        } else if (result === 'inexact' || !permissions.exactAlarmsGranted) {
          setSuccess('Pengingat aktif, tetapi waktunya mungkin tidak tepat karena izin alarm belum diberikan.')
        } else {
          setSuccess('Pengingat obat berhasil diaktifkan.')
        }
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'Pengingat belum dapat diaktifkan.')
      }
      return
    }

    try {
      await cancelMedicationReminders()
      setRemindersEnabled(false)
      window.localStorage.removeItem('tensiku-reminders-enabled')
      setSuccess('Pengingat obat sudah dinonaktifkan.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Pengingat belum dapat dinonaktifkan.')
    }
  }

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    let active = true
    let stateListener: PluginListenerHandle | undefined
    let notificationListener: PluginListenerHandle | undefined

    void CapacitorApp.addListener('appStateChange', (state) => {
      if (state.isActive && authenticated && remindersEnabled) void loadHome()
    }).then((listener) => {
      if (active) stateListener = listener
      else void listener.remove()
    }).catch((caught: unknown) => {
      if (active) setError(caught instanceof Error ? caught.message : 'Status aplikasi belum dapat dipantau.')
    })

    void LocalNotifications.addListener('localNotificationActionPerformed', () => {
      resetNotices()
      setScreen('meds')
    }).then((listener) => {
      if (active) notificationListener = listener
      else void listener.remove()
    }).catch((caught: unknown) => {
      if (active) setError(caught instanceof Error ? caught.message : 'Ketukan pengingat belum dapat ditangani.')
    })

    return () => {
      active = false
      void stateListener?.remove()
      void notificationListener?.remove()
    }
  }, [authenticated, loadHome, remindersEnabled])

  const latest = (home?.latestRecord ?? home?.latestBloodPressure ?? null) as BloodPressureRecord | null
  const todayItems = recordsFrom(home?.medicationsToday ?? home?.todayMedications)
  const todayTotal = todayItems.length || medications.length
  const todayStatusesAvailable = todayItems.some((item) => typeof item.status === 'string' || typeof item.taken === 'boolean')
  const todayTaken = todayItems.filter((item) => item.taken === true || (typeof item.status === 'string' && item.status.toUpperCase() === 'TAKEN')).length

  return (
    <div className={`app-shell${authReady && !authenticated ? ' auth-mode' : ''}`}>
      <main className={`mobile-page${authReady && !authenticated ? ' auth-page' : ''}`}>
        {!authReady && <div className="boot-status" role="status">Memuat sesi aman…</div>}
        <div key={screen} className="screen-transition">
          {authReady && !authenticated && (
            <AuthScreen
              onAuthenticated={onAuthenticated}
              onPrivacy={() => setPrivacyOpen(true)}
            />
          )}
          {authReady && authenticated && screen === 'home' && (
            <HomeScreen
              now={now}
              authenticated={authenticated}
              profile={profile}
              latest={latest}
              medicationCount={todayTotal}
              medicationTakenCount={todayTaken}
              medicationStatusAvailable={todayStatusesAvailable}
              adherence={adherence}
              tips={home?.tips}
              loading={loading}
              onNavigate={setScreen}
              onLogin={() => setScreen('auth')}
            />
          )}
          {authReady && authenticated && screen === 'record' && (
            <RecordScreen
              authenticated={authenticated}
              onLogin={() => setScreen('auth')}
              onSaved={(result, dangerTriggered) => {
                if (dangerTriggered) {
                  setError('')
                  setSuccess('')
                  setDangerRecord(result)
                  setScreen('danger')
                  return
                }
                setSuccess('Catatan tensi berhasil disimpan.')
                void loadHome()
              }}
            />
          )}
          {authReady && authenticated && screen === 'meds' && (
            <MedicationScreen
              authenticated={authenticated}
              medications={medications}
              adherence={adherence}
              onLogin={() => setScreen('auth')}
              onAdd={() => { resetNotices(); setEditingMedication(null); setScreen('add-medication') }}
              onEdit={(medication) => { resetNotices(); setEditingMedication(medication); setScreen('add-medication') }}
              onRefresh={loadHome}
            />
          )}
          {authReady && authenticated && screen === 'info' && (
            <EducationScreen medications={medications} onOpenMeds={() => setScreen('meds')} />
          )}
          {authReady && authenticated && screen === 'history' && (
            <HistoryScreen
              range={range}
              onRange={(value) => setRange(value)}
              records={records}
              summary={summary}
              loading={loading}
              authenticated={authenticated}
              onLogin={() => setScreen('auth')}
              onBack={() => setScreen('home')}
              onAdd={() => { resetNotices(); setScreen('record') }}
            />
          )}
          {authReady && authenticated && screen === 'profile' && (
            <ProfileScreen
              key={profile ? JSON.stringify(profile) : 'profile-pending'}
              profile={profile}
              authenticated={authenticated}
              onLogin={() => setScreen('auth')}
              onLogout={logout}
              remindersEnabled={remindersEnabled}
              canUseReminders={Capacitor.getPlatform() === 'android'}
              onReminderToggle={(enabled) => void toggleReminders(enabled)}
              currentYear={now.getFullYear()}
              onProfileChange={setProfile}
              onDelete={() => {
                const confirmed = window.confirm('Hapus akun dan seluruh data yang tersimpan? Tindakan ini tidak dapat dibatalkan.')
                if (!confirmed) return
                setLoading(true)
                apiRequest<void>('/me', { method: 'DELETE' })
                  .then(async () => {
                    await logout()
                    setSuccess('Akun dan data berhasil dihapus.')
                  })
                  .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : 'Akun belum dapat dihapus.'))
                  .finally(() => setLoading(false))
              }}
            />
          )}
          {authReady && authenticated && screen === 'add-medication' && (
            <AddMedicationScreen
              medication={editingMedication}
              onBack={() => setScreen('meds')}
              onSaved={() => {
                setSuccess('Obat berhasil disimpan.')
                setScreen('meds')
                void loadHome()
              }}
            />
          )}
          {authReady && authenticated && screen === 'danger' && (
            <DangerScreen record={dangerRecord} onHome={() => { setScreen('home'); void loadHome() }} />
          )}
        </div>

        {(error || success) && (
          <div className={error ? 'notice notice-error' : 'notice notice-success'} role={error ? 'alert' : 'status'}>
            <span>{error || success}</span>
            <button type="button" className="notice-close" aria-label="Tutup pesan" onClick={resetNotices}>×</button>
          </div>
        )}
        {authReady && authenticated && screen !== 'danger' && <BottomNav active={screen} onNavigate={(target) => { resetNotices(); setScreen(target) }} />}
      </main>
      {privacyOpen && (
        <div className="dialog-backdrop" role="presentation" onClick={() => setPrivacyOpen(false)}>
          <section className="dialog-card" role="dialog" aria-modal="true" aria-labelledby="privacy-title" onClick={(event) => event.stopPropagation()}>
            <h2 id="privacy-title">Persetujuan dan privasi</h2>
            <p>Nama, e-mail, dan nomor WhatsApp digunakan untuk akun. Data kesehatan digunakan untuk pencatatan tensi, pengobatan, dan pengingat obat. Anda dapat menghapus akun beserta data melalui Profil.</p>
            <p>Jangan masukkan informasi orang lain tanpa persetujuannya. Kebijakan lengkap perlu ditinjau sebelum aplikasi digunakan secara produksi.</p>
            <button type="button" className="button button-dark" onClick={() => setPrivacyOpen(false)}>Mengerti</button>
          </section>
        </div>
      )}
    </div>
  )
}

function HomeScreen(props: {
  now: Date
  authenticated: boolean
  profile: UserProfile | null
  latest: BloodPressureRecord | null
  medicationCount: number
  medicationTakenCount: number
  medicationStatusAvailable: boolean
  adherence: number | null
  tips: string | string[] | undefined
  loading: boolean
  onNavigate: (screen: Screen) => void
  onLogin: () => void
}) {
  const hour = props.now.getHours()
  const greeting = hour < 11 ? 'selamat pagi' : hour < 15 ? 'selamat siang' : hour < 19 ? 'selamat sore' : 'selamat malam'
  const bpDate = props.latest?.measuredAt ?? props.latest?.createdAt
  const category = props.latest?.category
  const rangeIndex = bpRangeIndex(category)
  const categoryState = bpCategoryClass(category).replace('category-', '')
  const hasReading = typeof props.latest?.systolic === 'number' && typeof props.latest.diastolic === 'number'
  const dailyProgress = props.medicationStatusAvailable && props.medicationCount > 0
    ? Math.round(Math.min(100, props.medicationTakenCount / props.medicationCount * 100))
    : 0
  const allDosesDone = props.medicationStatusAvailable &&
    props.medicationCount > 0 &&
    props.medicationTakenCount >= props.medicationCount
  const homeTip = Array.isArray(props.tips)
    ? props.tips.find((tip) => tip.trim())
    : props.tips
  const shortcuts: Array<{
    screen: Screen
    title: string
    subtitle: string
    icon: 'chart' | 'meds' | 'education' | 'profile'
  }> = [
    { screen: 'history', title: 'Riwayat tensi', subtitle: 'Grafik dan catatan', icon: 'chart' },
    { screen: 'meds', title: 'Jadwal obat', subtitle: 'Atur pengingat', icon: 'meds' },
    { screen: 'info', title: 'Edukasi', subtitle: 'Golongan & interaksi', icon: 'education' },
    { screen: 'profile', title: 'Profil & tampilan', subtitle: 'Pengaturan akun', icon: 'profile' },
  ]

  return (
    <>
      <header className="home-header">
        <div className="home-identity">
          <p className="date-label">{dateLabel(props.now)}</p>
          <p className="home-greeting">Halo, {greeting}</p>
          {props.authenticated && <h1 className="welcome-name">{displayName(props.profile)}</h1>}
        </div>
        <button type="button" className="round-button profile-button" aria-label={props.authenticated ? 'Buka profil' : 'Masuk'} onClick={props.authenticated ? () => props.onNavigate('profile') : props.onLogin}>
          {props.authenticated ? <span aria-hidden="true">{displayName(props.profile).slice(0, 1).toUpperCase()}</span> : <Icon name="bell" />}
        </button>
      </header>

      <section className={`bp-card card ${hasReading && category ? `bp-card-${categoryState}` : ''}`}>
        <div className="bp-card-heading">
          <div>
            <span className="bp-eyebrow">Ringkasan kesehatan</span>
            <h2>Tekanan darah terakhir</h2>
          </div>
          <span className="bp-heading-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M20.8 8.7c0 5.2-8.8 11-8.8 11s-8.8-5.8-8.8-11a4.7 4.7 0 0 1 8.8-2.3 4.7 4.7 0 0 1 8.8 2.3Z" /></svg>
          </span>
        </div>
        {hasReading ? (
          <>
            <div className="bp-reading">
              <strong>{props.latest?.systolic}/{props.latest?.diastolic}</strong><span>mmHg</span>
            </div>
            <div className="bp-status-row">
              <span className={`category-chip ${bpCategoryClass(category)}`}>{bpCategoryLabel(category)}</span>
              {typeof props.latest?.pulse === 'number' && (
                <span className="bp-pulse">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12h-4l-2.3 5L9 6l-2.2 6H4" /></svg>
                  {props.latest.pulse} bpm
                </span>
              )}
            </div>
            {rangeIndex !== null && (
              <div
                className="bp-range"
                role="img"
                aria-label={`Rentang kategori tekanan darah. Hasil Anda berada pada kategori ${bpCategoryLabel(category)}.`}
              >
                <div className="bp-range-track" aria-hidden="true">
                  <span className="bp-range-marker" style={{ left: `${(rangeIndex + 0.5) * 25}%` }} />
                </div>
                <div className="bp-range-labels" aria-hidden="true">
                  {['Normal', 'Normal tinggi', 'Hipertensi', 'Bahaya'].map((label, index) => (
                    <span className={index === rangeIndex ? 'bp-range-label-active' : ''} key={label}>{label}</span>
                  ))}
                </div>
              </div>
            )}
            <p className="bp-measured-at">
              <Icon name="clock" />
              {bpDate ? `Diukur ${historyDateTime(bpDate)}` : 'Waktu pengukuran tidak tersedia'}
            </p>
          </>
        ) : (
          <div className="empty-bp">
            <strong>{props.loading ? 'Memuat catatan…' : 'Belum ada catatan tensi'}</strong>
            <span>{props.authenticated ? 'Simpan hasil pengukuran untuk melihat ringkasannya di sini.' : 'Masuk untuk melihat catatan pribadi Anda.'}</span>
          </div>
        )}
        <div className="bp-actions">
          <button type="button" className="bp-action bp-action-primary" onClick={() => props.authenticated ? props.onNavigate('record') : props.onLogin()}>
            <span aria-hidden="true">+</span>
            <span>Catat tensi</span>
          </button>
          <button type="button" className="bp-action bp-action-secondary" onClick={() => props.authenticated ? props.onNavigate('history') : props.onLogin()}>
            <HomeShortcutIcon name="chart" /> Lihat grafik
          </button>
        </div>
      </section>

      <section className="medication-summary card">
        <div className="medication-summary-heading">
          <div>
            <h2>Pengingat obat</h2>
            <p>Ringkasan jadwal hari ini</p>
          </div>
          <button type="button" className="dashboard-text-link" onClick={() => props.authenticated ? props.onNavigate('meds') : props.onLogin()}>
            Semua jadwal <span aria-hidden="true">›</span>
          </button>
        </div>
        <div className="medication-metrics">
          <div>
            <strong>{!props.authenticated || !props.medicationStatusAvailable ? 'Belum ada' : `${props.medicationTakenCount} dari ${props.medicationCount}`}</strong>
            <span>selesai hari ini</span>
          </div>
          <div>
            <strong>{props.adherence === null ? 'Belum ada' : `${Math.round(props.adherence)}%`}</strong>
            <span>kepatuhan 7 hari</span>
          </div>
        </div>
        {props.medicationStatusAvailable && props.medicationCount > 0 && (
          <div className="medication-progress" role="progressbar" aria-label="Jadwal obat yang selesai hari ini" aria-valuemin={0} aria-valuemax={100} aria-valuenow={dailyProgress}>
            <span style={{ width: `${dailyProgress}%` }} />
          </div>
        )}
        <p className={`medication-summary-status${allDosesDone ? ' is-complete' : ''}`}>
          {props.loading && !props.medicationCount
            ? 'Memuat jadwal obat…'
            : !props.authenticated
              ? 'Masuk untuk melihat jadwal obat Anda.'
              : !props.medicationCount
                ? 'Belum ada jadwal obat hari ini.'
                : props.medicationStatusAvailable
                  ? allDosesDone
                    ? 'Semua jadwal hari ini sudah ditandai selesai.'
                    : `Masih ada ${Math.max(0, props.medicationCount - props.medicationTakenCount)} jadwal yang perlu diperiksa.`
                  : 'Buka jadwal untuk melihat waktu minum obat.'}
        </p>
      </section>

      <section className="dashboard-features">
        <div className="dashboard-section-heading">
          <h2>Fitur kesehatan</h2>
          <span>Pintasan</span>
        </div>
        <div className="dashboard-shortcuts">
          {shortcuts.map((shortcut) => (
            <button type="button" className="dashboard-shortcut" key={shortcut.screen} onClick={() => props.onNavigate(shortcut.screen)}>
              <span className={`shortcut-icon shortcut-icon-${shortcut.icon}`} aria-hidden="true">
                <HomeShortcutIcon name={shortcut.icon} />
              </span>
              <span className="shortcut-copy">
                <strong>{shortcut.title}</strong>
                <small>{shortcut.subtitle}</small>
              </span>
              <span className="shortcut-arrow" aria-hidden="true">›</span>
            </button>
          ))}
        </div>
      </section>

      <section className="dashboard-note card">
        <span className="dashboard-note-icon" aria-hidden="true">i</span>
        <div>
          <h2>Informasi penting</h2>
          <p>{typeof homeTip === 'string' && homeTip.trim()
            ? homeTip
            : 'TensiKu membantu mencatat hasil pengukuran dan jadwal yang Anda atur. Aplikasi tidak mendiagnosis atau menyarankan perubahan dosis.'}</p>
        </div>
      </section>
      {!props.authenticated && (
        <button type="button" className="text-link home-signin" onClick={props.onLogin}>Masuk atau buat akun untuk mulai</button>
      )}
    </>
  )
}

function HomeShortcutIcon({ name }: { name: 'chart' | 'meds' | 'education' | 'profile' }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {name === 'chart' && <><path d="M4 19.5h16M6.5 15l4-4 3 2.5L18 7" /><path d="M14.5 7H18v3.5" /></>}
      {name === 'meds' && <><path d="M8 4h8a4 4 0 0 1 0 8H8a4 4 0 0 1 0-8Z" /><path d="m7 11 10-6" /></>}
      {name === 'education' && <><path d="M3 5.5c3.5-1.2 6.5-.6 9 1.5v13c-2.5-2.1-5.5-2.7-9-1.5z" /><path d="M21 5.5c-3.5-1.2-6.5-.6-9 1.5v13c2.5-2.1 5.5-2.7 9-1.5z" /></>}
      {name === 'profile' && <><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></>}
    </svg>
  )
}

function BottomNav({ active, onNavigate }: { active: Screen; onNavigate: (screen: Screen) => void }) {
  return (
    <nav className="bottom-nav" aria-label="Navigasi utama">
      {navItems.map((item) => {
        const selected = active === item.screen || (item.screen === 'meds' && active === 'add-medication')
        return (
          <button type="button" key={item.screen} className={`nav-item ${selected ? 'nav-active' : ''}`} aria-current={selected ? 'page' : undefined} onClick={() => onNavigate(item.screen)}>
            <span className="nav-icon"><NavIcon name={item.icon} /></span>
            <span>{item.label}</span>
          </button>
        )
      })}
    </nav>
  )
}

function NavIcon({ name }: { name: 'home' | 'record' | 'meds' | 'education' }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {name === 'home' && <path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z" />}
      {name === 'record' && <><circle cx="12" cy="12" r="9" /><path d="M12 8v8M8 12h8" /></>}
      {name === 'meds' && <><path d="M8 4h8a4 4 0 0 1 0 8H8a4 4 0 0 1 0-8Z" /><path d="m7 11 10-6M12 12v8" /></>}
      {name === 'education' && <><path d="M3 5.5c3.5-1.2 6.5-.6 9 1.5v13c-2.5-2.1-5.5-2.7-9-1.5z" /><path d="M21 5.5c-3.5-1.2-6.5-.6-9 1.5v13c2.5-2.1 5.5-2.7 9-1.5z" /></>}
    </svg>
  )
}

function Icon({ name }: { name: 'bell' | 'clock' | 'arrow' }) {
  if (name === 'bell') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></svg>
  if (name === 'clock') return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
}

function ProgressRing({ percent }: { percent: number | null }) {
  const normalized = Math.min(100, Math.max(0, percent ?? 0))
  return (
    <svg className="progress-ring" viewBox="0 0 64 64" aria-label={percent === null ? 'Data kepatuhan belum tersedia' : `Kepatuhan ${Math.round(normalized)} persen`} role="img">
      <circle className="ring-track" cx="32" cy="32" r="26" />
      <circle className="ring-value" cx="32" cy="32" r="26" strokeDasharray="163.4" strokeDashoffset={163.4 * (1 - normalized / 100)} />
      <text className="ring-label" x="32" y="33" transform="rotate(90 32 33)">{percent === null ? '' : `${Math.round(normalized)}%`}</text>
    </svg>
  )
}

function AuthScreen({ onAuthenticated, onPrivacy }: {
  onAuthenticated: (
    tokens: TokenPair,
    profile: UserProfile | undefined,
    rememberSession: boolean,
  ) => Promise<void>
  onPrivacy: () => void
}) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [name, setName] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [passwordVisible, setPasswordVisible] = useState(false)
  const [rememberSession, setRememberSession] = useState(false)
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState('')
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError('')
    if (mode === 'register' && !consent) {
      setFormError('Persetujuan pengolahan data perlu dicentang untuk mendaftar.')
      return
    }
    setBusy(true)
    try {
      const native = Capacitor.isNativePlatform()
      const path = `${native ? '/auth' : '/auth/web'}/${mode}`
      const body = mode === 'register'
        ? { name: name.trim(), whatsapp: whatsapp.trim(), email: email.trim(), password, consent: true, remember: rememberSession }
        : { email: email.trim(), password, remember: rememberSession }
      const response = await apiRequest<UnknownRecord>(path, {
        method: 'POST',
        credentials: native ? undefined : 'include',
        body: JSON.stringify(body),
      })
      if (
        typeof response.accessToken !== 'string' ||
        (native && typeof response.refreshToken !== 'string')
      ) {
        throw new Error('Respons masuk tidak lengkap. Silakan coba lagi.')
      }
      const user = isRecord(response.user) ? response.user as UserProfile : undefined
      const tokens: TokenPair = {
        accessToken: response.accessToken,
        ...(typeof response.refreshToken === 'string' ? { refreshToken: response.refreshToken } : {}),
      }
      await onAuthenticated(tokens, user, rememberSession)
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : 'Tidak dapat memproses akun. Periksa koneksi Anda.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="auth-screen">
      <div className="brand-lockup">
        <span className="brand-mark">
          <svg className="brand-heart" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 8.7c0 5.2-8.8 11-8.8 11s-8.8-5.8-8.8-11a4.7 4.7 0 0 1 8.8-2.3 4.7 4.7 0 0 1 8.8 2.3Z" /></svg>
        </span>
        <strong>TensiKu</strong>
      </div>
      <h1 className="auth-title">{mode === 'login' ? 'Masuk ke TensiKu' : 'Buat akun, mulai catat dengan tenang.'}</h1>
      <p className="auth-intro">
        {mode === 'login'
          ? 'Masuk untuk melihat catatan tekanan darah dan jadwal obatmu.'
          : 'Simpan catatan tekanan darah dan obatmu di satu tempat. Isi data ini dulu, nanti kamu bisa masuk pakai e-mail.'}
      </p>
      <div className="segmented" role="tablist" aria-label="Pilih masuk atau daftar">
        <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'segment-selected' : ''} onClick={() => { setMode('login'); setFormError('') }}>Masuk</button>
        <button type="button" role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'segment-selected' : ''} onClick={() => { setMode('register'); setFormError('') }}>Daftar</button>
      </div>
      <form className="form-stack" onSubmit={(event) => void submit(event)}>
        {mode === 'register' && (
          <label className="field-label">Nama lengkap
            <input autoComplete="name" required value={name} onChange={(event) => setName(event.target.value)} placeholder="Nama yang biasa kamu pakai" />
          </label>
        )}
        {mode === 'register' && (
          <label className="field-label">Nomor WhatsApp
            <input type="tel" inputMode="tel" autoComplete="tel" required value={whatsapp} onChange={(event) => setWhatsapp(event.target.value)} placeholder="08xx atau +62..." />
            <small className="field-hint">Gunakan nomor yang masih aktif.</small>
          </label>
        )}
        <label className="field-label">E-mail
          <input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="nama@email.com" />
        </label>
        <div className="field-label password-field">
          <label htmlFor="auth-password">Kata sandi</label>
          <div className="password-input-wrap">
            <input id="auth-password" type={passwordVisible ? 'text' : 'password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Minimal 8 karakter" />
            <button
              type="button"
              className="password-toggle"
              aria-label={passwordVisible ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
              aria-pressed={passwordVisible}
              aria-controls="auth-password"
              onClick={() => setPasswordVisible((visible) => !visible)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                {passwordVisible
                  ? <><path d="m3 3 18 18" /><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" /><path d="M9.9 5.2A10.7 10.7 0 0 1 12 5c6.4 0 10 7 10 7a15.7 15.7 0 0 1-3.1 3.8M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7c1.5 0 2.8-.4 4-1" /></>
                  : <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>}
              </svg>
            </button>
          </div>
        </div>
        <label className="remember-option">
          <input
            type="checkbox"
            checked={rememberSession}
            onChange={(event) => setRememberSession(event.target.checked)}
          />
          <span>
            <strong>Simpan login di perangkat ini</strong>
            <small>Jangan aktifkan di perangkat bersama.</small>
          </span>
        </label>
        {mode === 'register' && (
          <div className="consent-line">
            <input id="health-consent" type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
            <span><label htmlFor="health-consent">Saya setuju data kesehatan saya dipakai untuk layanan TensiKu.</label> <button type="button" className="inline-link" onClick={onPrivacy}>Baca info privasi</button></span>
          </div>
        )}
        {formError && <p className="form-error" role="alert">{formError}</p>}
        <button className="button button-primary" disabled={busy}>{busy ? 'Memproses…' : mode === 'login' ? 'Masuk' : 'Daftar'}</button>
      </form>
      <p className="disclaimer">TensiKu membantu mencatat, bukan menggantikan saran dokter atau apoteker.</p>
    </section>
  )
}

function PageHeader({ title, onBack }: { title: string; onBack?: () => void }) {
  return (
    <header className="page-header">
      {onBack && <button type="button" className="round-button back-round" aria-label="Kembali" onClick={onBack}>←</button>}
      <h1>{title}</h1>
    </header>
  )
}

function NumberStepperButtons({ value, min, max, label, onChange, compact = false }: {
  value: string
  min: number
  max: number
  label: string
  onChange: (value: string) => void
  compact?: boolean
}) {
  const numericValue = Number(value)
  const hasValue = value !== '' && Number.isFinite(numericValue)
  const adjust = (amount: number) => {
    if (!hasValue) return
    onChange(String(Math.max(min, Math.min(max, numericValue + amount))))
  }

  return (
    <div className={`number-stepper-controls${compact ? ' number-stepper-compact' : ''}`}>
      <button type="button" aria-label={`Kurangi ${label}`} disabled={!hasValue || numericValue <= min} onClick={() => adjust(-1)}>−</button>
      <button type="button" aria-label={`Tambah ${label}`} disabled={!hasValue || numericValue >= max} onClick={() => adjust(1)}>+</button>
    </div>
  )
}

function RecordScreen({ authenticated, onLogin, onSaved }: {
  authenticated: boolean
  onLogin: () => void
  onSaved: (result: BloodPressureRecord, dangerTriggered: boolean) => void
}) {
  const [systolic, setSystolic] = useState('')
  const [diastolic, setDiastolic] = useState('')
  const [pulse, setPulse] = useState('')
  const [condition, setCondition] = useState('Istirahat')
  const [severeSymptoms, setSevereSymptoms] = useState(false)
  const [symptomNote, setSymptomNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [savedResult, setSavedResult] = useState<BloodPressureRecord | null>(null)
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setMessage('')
    if (!authenticated) { onLogin(); return }
    const systolicValue = Number(systolic)
    const diastolicValue = Number(diastolic)
    const pulseValue = pulse ? Number(pulse) : undefined
    if (systolicValue < 50 || systolicValue > 300 || diastolicValue < 30 || diastolicValue > 200 || (pulseValue !== undefined && (pulseValue < 30 || pulseValue > 250))) {
      setMessage('Periksa kembali rentang angka yang dimasukkan.')
      return
    }
    if (diastolicValue >= systolicValue) {
      setMessage('Angka diastolik harus lebih rendah dari sistolik.')
      return
    }
    setBusy(true)
    try {
      const result = await apiRequest<BloodPressureRecord>('/bp-records', {
        method: 'POST',
        body: JSON.stringify({
          systolic: systolicValue,
          diastolic: diastolicValue,
          ...(pulseValue !== undefined ? { pulse: pulseValue } : {}),
          note: severeSymptoms && symptomNote.trim()
            ? `${condition}, gejala: ${symptomNote.trim()}`
            : condition,
          hasSevereSymptoms: severeSymptoms,
          measuredAt: new Date().toISOString(),
        }),
      })
      setSavedResult(result)
      onSaved(result, severeSymptoms || result.category?.toLowerCase().includes('bahaya') === true || result.category?.toLowerCase().includes('danger') === true)
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : 'Catatan belum dapat disimpan.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <PageHeader title="Catat tekanan darah" />
      {!authenticated ? (
        <EmptyState title="Masuk untuk mencatat" text="Catatan tensi disimpan aman di akun Anda." action="Masuk atau daftar" onAction={onLogin} />
      ) : (
        <form className="form-stack record-form" onSubmit={(event) => void submit(event)}>
          <div className="bp-input-grid">
            <div className="bp-input-card sky-card">
              <label htmlFor="bp-systolic">Sistolik (atas)</label>
              <div className="bp-number-row">
                <input id="bp-systolic" className="custom-stepper-input" inputMode="numeric" pattern="[0-9]*" type="number" min="50" max="300" required value={systolic} onChange={(event) => setSystolic(event.target.value)} placeholder="" />
                <NumberStepperButtons value={systolic} min={50} max={300} label="sistolik" onChange={setSystolic} />
              </div>
              <span>mmHg</span>
            </div>
            <div className="bp-input-card mint-card">
              <label htmlFor="bp-diastolic">Diastolik (bawah)</label>
              <div className="bp-number-row">
                <input id="bp-diastolic" className="custom-stepper-input" inputMode="numeric" pattern="[0-9]*" type="number" min="30" max="200" required value={diastolic} onChange={(event) => setDiastolic(event.target.value)} placeholder="" />
                <NumberStepperButtons value={diastolic} min={30} max={200} label="diastolik" onChange={setDiastolic} />
              </div>
              <span>mmHg</span>
            </div>
          </div>
          <div className="field-label">
            <label htmlFor="bp-pulse">Denyut nadi (opsional)</label>
            <div className="input-with-suffix">
              <div className="pulse-number-row">
                <input id="bp-pulse" className="custom-stepper-input" inputMode="numeric" type="number" min="30" max="250" value={pulse} onChange={(event) => setPulse(event.target.value)} placeholder="" />
                <NumberStepperButtons value={pulse} min={30} max={250} label="denyut nadi" onChange={setPulse} compact />
              </div>
              <span>kali/menit</span>
            </div>
          </div>
          <fieldset className="choice-field">
            <legend>Kondisi saat mengukur</legend>
            <div className="choice-pills">
              {['Istirahat', 'Habis olahraga', 'Lainnya'].map((value) => <button type="button" key={value} className={condition === value ? 'choice-selected' : ''} aria-pressed={condition === value} onClick={() => setCondition(value)}>{value}</button>)}
            </div>
          </fieldset>
          <label className="check-card">
            <input type="checkbox" checked={severeSymptoms} onChange={(event) => setSevereSymptoms(event.target.checked)} />
            <span>Catat adanya gejala berat</span>
          </label>
          {severeSymptoms && (
            <div className="symptom-notes">
              <label htmlFor="bp-symptom-notes">Gejala berat apa yang Anda rasakan?</label>
              <textarea
                id="bp-symptom-notes"
                aria-describedby="bp-symptom-note-hint"
                rows={3}
                maxLength={500}
                value={symptomNote}
                onChange={(event) => setSymptomNote(event.target.value)}
                placeholder="Tulis catatan gejala di sini (opsional)"
              />
              <small id="bp-symptom-note-hint">
                {symptomNote.length}/500 karakter. Catatan ini akan tersimpan bersama pengukuran.
              </small>
            </div>
          )}
          <p className="muted-copy">Kategori ditentukan oleh server setelah catatan disimpan.</p>
          {message && <p className="form-error" role="alert">{message}</p>}
          {savedResult?.category && (
            <div className={`result-category ${bpCategoryClass(savedResult.category)}`} role="status">
              <strong>Kategori: {bpCategoryLabel(savedResult.category)}</strong>
              {typeof savedResult.message === 'string' && <p>{savedResult.message}</p>}
              {(savedResult.category.toLowerCase().includes('bahaya') || savedResult.category.toLowerCase().includes('danger')) && (
                <p className="danger-disclaimer">Catatan ini memerlukan perhatian segera. Ikuti pesan dari layanan kesehatan setempat.</p>
              )}
            </div>
          )}
          <button className="button button-primary" disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan catatan'}</button>
          <p className="disclaimer">Aplikasi tidak mendiagnosis dan tidak menyarankan perubahan dosis atau terapi.</p>
        </form>
      )}
    </>
  )
}

function MedicationScreen({ authenticated, medications, adherence, onLogin, onAdd, onEdit, onRefresh }: {
  authenticated: boolean
  medications: Medication[]
  adherence: number | null
  onLogin: () => void
  onAdd: () => void
  onEdit: (medication: Medication) => void
  onRefresh: () => Promise<void>
}) {
  const [busyId, setBusyId] = useState('')
  const [feedback, setFeedback] = useState('')
  const logMedication = async (medication: Medication, status: 'taken' | 'missed', index: number) => {
    if (!medication.id) {
      setFeedback('Jadwal ini belum memiliki ID dari server.')
      return
    }
    const times = medication.times ?? medication.schedule ?? []
    setBusyId(`${medication.id}-${index}`)
    setFeedback('')
    try {
      await apiRequest('/medication-logs', {
        method: 'POST',
        body: JSON.stringify({
          medicationId: medication.id,
          scheduledAt: scheduledDate(times[index]),
          status: status === 'taken' ? 'TAKEN' : 'MISSED',
        }),
      })
      setFeedback(status === 'taken' ? 'Catatan minum obat tersimpan.' : 'Catatan terlewat tersimpan.')
      await onRefresh()
    } catch (caught) {
      setFeedback(caught instanceof Error ? caught.message : 'Catatan obat belum dapat disimpan.')
    } finally {
      setBusyId('')
    }
  }
  return (
    <>
      <PageHeader title="Pengingat obat" />
      {!authenticated ? (
        <EmptyState title="Jadwal obat Anda" text="Masuk untuk melihat jadwal pribadi dan mencatat pengingat." action="Masuk atau daftar" onAction={onLogin} />
      ) : (
        <>
          <section className="adherence-card card butter-card">
            <div className="adherence-content">
              <span className="adherence-period">RINGKASAN 7 HARI</span>
              <h2>Kepatuhan obat</h2>
              <p>{adherence === null
                ? 'Data akan muncul setelah tersedia.'
                : adherence === 0
                  ? 'Belum ada dosis tercatat diminum.'
                  : 'Berdasarkan catatan minum obat Anda.'}</p>
            </div>
            <ProgressRing percent={adherence} />
          </section>
          {feedback && <p className="inline-feedback" role="status">{feedback}</p>}
          {medications.length ? (
            <div className="medication-list">
              {medications.map((medication, index) => {
                const times = medication.times ?? medication.schedule ?? []
                return (
                  <article className={`medication-card card ${index === 0 ? 'medication-next' : ''}`} key={medication.id ?? `${medication.name ?? 'obat'}-${index}`}>
                    <div className="medication-heading">
                      <div className="medication-title">
                        <h2>{medication.name || 'Nama obat tidak tersedia'}</h2>
                        {medication.strength && <span className="medication-strength">{medication.strength}</span>}
                      </div>
                      <button type="button" className="text-link medication-edit" onClick={() => onEdit(medication)}>Ubah jadwal</button>
                    </div>
                    {times.length ? times.map((time, timeIndex) => (
                      <div className="schedule-entry" key={`${time}-${timeIndex}`}>
                        <div className="medication-time"><Icon name="clock" /><span>{timeFrom(time)}</span></div>
                        <div className="medication-actions">
                          <button type="button" className="button-small button-dark" disabled={busyId === `${medication.id}-${timeIndex}`} onClick={() => void logMedication(medication, 'taken', timeIndex)}>Sudah minum</button>
                          <button type="button" className="button-small button-outline" disabled={busyId === `${medication.id}-${timeIndex}`} onClick={() => void logMedication(medication, 'missed', timeIndex)}>Terlewat</button>
                        </div>
                      </div>
                    )) : <p>Jadwal waktu belum tersedia.</p>}
                    <button type="button" className="text-link medication-delete" onClick={() => {
                      if (!medication.id || !window.confirm('Hapus jadwal obat ini?')) return
                      setBusyId(medication.id)
                      apiRequest<void>(`/medications/${encodeURIComponent(medication.id)}`, { method: 'DELETE' })
                        .then(() => onRefresh())
                        .catch((caught: unknown) => setFeedback(caught instanceof Error ? caught.message : 'Jadwal belum dapat dihapus.'))
                        .finally(() => setBusyId(''))
                    }}>Hapus jadwal</button>
                  </article>
                )
              })}
            </div>
          ) : (
            <EmptyState title="Belum ada jadwal obat" text="Tambahkan jadwal yang telah ditetapkan untuk Anda." action="Tambah obat" onAction={onAdd} />
          )}
          <button type="button" className="button button-add-medication" onClick={onAdd}>
            <span className="add-medication-icon" aria-hidden="true">+</span>
            <span>Tambah obat</span>
          </button>
          <p className="disclaimer">Angka dan nama obat hanya contoh tampilan, bukan anjuran terapi. Jangan mengubah dosis tanpa arahan dokter atau apoteker.</p>
        </>
      )}
    </>
  )
}

function AddMedicationScreen({ medication, onBack, onSaved }: { medication: Medication | null; onBack: () => void; onSaved: () => void }) {
  const [name, setName] = useState(medication?.name ?? '')
  const savedStrength = medication?.strength ?? ''
  const strengthParts = savedStrength.match(/^(.*?)\s*(mg|ml)$/i)
  const initialStrengthValue = strengthParts ? strengthParts[1].trim() : savedStrength
  const initialStrengthUnit = strengthParts?.[2].toLowerCase() === 'ml' ? 'ml' : 'mg'
  const [strength, setStrength] = useState(initialStrengthValue)
  const [strengthUnit, setStrengthUnit] = useState<'mg' | 'ml'>(initialStrengthUnit)
  const [frequency, setFrequency] = useState(`${medication?.times?.length ?? 1} kali sehari`)
  const [times, setTimes] = useState(medication?.times?.length ? medication.times : ['08:00'])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const updateTime = (index: number, value: string) => setTimes((current) => current.map((time, position) => position === index ? value : time))
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    setMessage('')
    try {
    const strengthValue = strength.trim()
      const payload = {
        name: name.trim(),
      strength: strengthValue === initialStrengthValue && strengthUnit === initialStrengthUnit
        ? savedStrength
        : `${strengthValue} ${strengthUnit}`,
        times,
        ...(medication?.id ? { active: true } : {}),
      }
      await apiRequest(medication?.id ? `/medications/${encodeURIComponent(medication.id)}` : '/medications', {
        method: medication?.id ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      })
      onSaved()
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : 'Obat belum dapat disimpan.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="medication-editor">
      <PageHeader title={medication ? 'Ubah jadwal obat' : 'Tambah obat'} onBack={onBack} />
      <form className="form-stack medication-form" onSubmit={(event) => void submit(event)}>
        <label className="field-label">Nama obat<input required value={name} onChange={(event) => setName(event.target.value)} placeholder="Sesuai resep atau arahan tenaga kesehatan" /></label>
        <label className="field-label">Kekuatan
          <span className="strength-input-group">
            <input required inputMode="decimal" value={strength} onChange={(event) => setStrength(event.target.value)} placeholder="Contoh: 5" />
            <span className="strength-unit-switch" role="group" aria-label="Satuan kekuatan obat">
              {(['mg', 'ml'] as const).map((unit) => (
                <button type="button" key={unit} className={strengthUnit === unit ? 'unit-selected' : ''} aria-pressed={strengthUnit === unit} onClick={() => setStrengthUnit(unit)}>{unit}</button>
              ))}
            </span>
          </span>
        </label>
        <fieldset className="choice-field">
          <legend>Frekuensi</legend>
          <div className="choice-pills">
            {['1 kali sehari', '2 kali sehari', '3 kali sehari'].map((value, index) => <button type="button" key={value} className={frequency === value ? 'choice-selected' : ''} aria-pressed={frequency === value} onClick={() => {
              setFrequency(value)
              setTimes((current) => Array.from({ length: index + 1 }, (_, slot) => current[slot] ?? ['08:00', '14:00', '20:00'][slot]))
            }}>{value}</button>)}
          </div>
        </fieldset>
        <fieldset className="choice-field">
          <legend>Jam minum</legend>
          {times.map((time, index) => (
            <div className="time-entry" key={`${index}-${time}`}>
              <input aria-label={`Jam minum ${index + 1}`} type="time" value={time} onChange={(event) => updateTime(index, event.target.value)} />
              {times.length > 1 && <button type="button" className="icon-button" aria-label={`Hapus jam ${index + 1}`} onClick={() => setTimes((current) => current.filter((_, position) => position !== index))}>×</button>}
            </div>
          ))}
          <button type="button" className="text-link" onClick={() => setTimes((current) => [...current, '20:00'])}>+ Tambah jam</button>
        </fieldset>
        {message && <p className="form-error" role="alert">{message}</p>}
        <p className="disclaimer">Masukkan hanya jadwal yang telah ditentukan dokter atau apoteker. TensiKu tidak memberi anjuran obat atau dosis.</p>
        <button className="button button-primary" disabled={busy}>{busy ? 'Menyimpan…' : medication ? 'Simpan perubahan' : 'Simpan obat'}</button>
      </form>
    </div>
  )
}

function HistoryScreen({ range, onRange, records, summary, loading, authenticated, onLogin, onBack, onAdd }: {
  range: Range
  onRange: (value: Range) => void
  records: BloodPressureRecord[]
  summary: SummaryData | null
  loading: boolean
  authenticated: boolean
  onLogin: () => void
  onBack: () => void
  onAdd: () => void
}) {
  const [historySection, setHistorySection] = useState<'blood-pressure' | 'treatment'>('blood-pressure')
  const points = records.length ? records : summary?.points ?? summary?.records ?? []
  const chartPoints = points
    .filter((point): point is BloodPressureRecord & { systolic: number; diastolic: number } =>
      typeof point.systolic === 'number' && typeof point.diastolic === 'number')
    .sort((a, b) => {
      const aDate = new Date(a.measuredAt ?? a.createdAt ?? 0).getTime()
      const bDate = new Date(b.measuredAt ?? b.createdAt ?? 0).getTime()
      return (Number.isNaN(aDate) ? 0 : aDate) - (Number.isNaN(bDate) ? 0 : bDate)
    })
  const recentPoints = [...chartPoints].reverse()
  const average = isRecord(summary?.average) ? summary.average : null
  const highest = isRecord(summary?.highest) ? summary.highest : null
  const lowest = chartPoints.length
    ? chartPoints.reduce((lowest, point) => point.systolic < lowest.systolic ? point : lowest)
    : null
  const max = Math.max(160, ...chartPoints.map((point) => point.systolic))
  const min = Math.min(40, ...chartPoints.map((point) => point.diastolic))
  const valueRange = Math.max(1, max - min)
  const xFor = (index: number) => chartPoints.length < 2 ? 160 : 10 + index * (300 / (chartPoints.length - 1))
  const yFor = (value: number) => 30 + ((max - value) / valueRange) * 150
  const makeSmoothPath = (field: 'systolic' | 'diastolic', closeToBaseline = false) => {
    const coordinates = chartPoints.map((point, index) => [xFor(index), yFor(point[field])] as const)
    if (!coordinates.length) return ''

    const [firstX, firstY] = coordinates[0]
    const line = coordinates.slice(1).reduce((path, [x, y], index) => {
      const [previousX, previousY] = coordinates[index]
      const middleX = (previousX + x) / 2
      return `${path} C ${middleX},${previousY} ${middleX},${y} ${x},${y}`
    }, `M ${firstX},${firstY}`)

    if (!closeToBaseline) return line
    const [lastX] = coordinates[coordinates.length - 1]
    return `${line} L ${lastX},190 L ${firstX},190 Z`
  }

  return (
    <>
      <PageHeader title={historySection === 'blood-pressure' ? 'Riwayat tensi' : 'Riwayat berobat'} onBack={onBack} />
      {!authenticated ? <EmptyState title="Riwayat pribadi" text="Masuk untuk melihat pengukuran dan ringkasan Anda." action="Masuk atau daftar" onAction={onLogin} /> : (
        <>
          <div className="segmented history-section-tabs" role="group" aria-label="Jenis riwayat">
            <button type="button" className={historySection === 'blood-pressure' ? 'segment-selected' : ''} aria-pressed={historySection === 'blood-pressure'} onClick={() => setHistorySection('blood-pressure')}>Tekanan darah</button>
            <button type="button" className={historySection === 'treatment' ? 'segment-selected' : ''} aria-pressed={historySection === 'treatment'} onClick={() => setHistorySection('treatment')}>Kunjungan berobat</button>
          </div>
          {historySection === 'treatment' ? <TreatmentHistoryPanel /> : (
            <>
              <p className="history-intro">Pantau perubahan tekanan darah dari waktu ke waktu.</p>
              <div className="segmented range-segment" role="group" aria-label="Rentang riwayat">
                {([['7d', '7 hari'], ['30d', '30 hari'], ['3m', '3 bulan']] as const).map(([value, label]) => <button type="button" key={value} className={range === value ? 'segment-selected' : ''} aria-pressed={range === value} onClick={() => onRange(value)}>{label}</button>)}
              </div>
              {loading ? (
                <section className="card history-loading" role="status">Memuat riwayat tensi…</section>
              ) : chartPoints.length ? (
                <>
              <section className="card chart-card">
                <div className="chart-heading">
                  <div>
                    <h2>Perubahan tekanan darah</h2>
                    <p>{chartPoints.length} catatan · mmHg</p>
                  </div>
                  <span className="chart-period">{range === '7d' ? '7 hari' : range === '30d' ? '30 hari' : '3 bulan'}</span>
                </div>
                <div className="chart-legend">
                  <span><i className="legend-blue" />Sistolik</span>
                  <span><i className="legend-green" />Diastolik</span>
                </div>
                <svg className="history-chart" viewBox="0 0 320 210" role="img" aria-label={`Grafik sistolik dan diastolik, ${chartPoints.length} catatan`}>
                  <defs>
                    <linearGradient id="systolic-area" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0%" stopColor="#75498b" stopOpacity="0.18" />
                      <stop offset="100%" stopColor="#75498b" stopOpacity="0.01" />
                    </linearGradient>
                    <linearGradient id="diastolic-area" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0%" stopColor="#527e63" stopOpacity="0.12" />
                      <stop offset="100%" stopColor="#527e63" stopOpacity="0.01" />
                    </linearGradient>
                  </defs>
                  {[30, 80, 130, 180].map((y) => <line key={y} x1="0" x2="320" y1={y} y2={y} className="chart-grid" />)}
                  <path d={makeSmoothPath('systolic', true)} className="chart-area-systolic" />
                  <path d={makeSmoothPath('diastolic', true)} className="chart-area-diastolic" />
                  <path d={makeSmoothPath('systolic')} className="chart-systolic" />
                  <path d={makeSmoothPath('diastolic')} className="chart-diastolic" />
                  {chartPoints.map((point, index) => (
                    <g key={point.id ?? index}>
                      <circle cx={xFor(index)} cy={yFor(point.systolic)} r="8" className="chart-point-halo-systolic" />
                      <circle cx={xFor(index)} cy={yFor(point.diastolic)} r="8" className="chart-point-halo-diastolic" />
                      <circle cx={xFor(index)} cy={yFor(point.systolic)} r="4.5" className="chart-point-systolic" />
                      <circle cx={xFor(index)} cy={yFor(point.diastolic)} r="4.5" className="chart-point-diastolic" />
                    </g>
                  ))}
                </svg>
                {chartPoints.length > 1 && (
                  <div className="chart-dates">
                    <span>{historyShortDate(chartPoints[0].measuredAt ?? chartPoints[0].createdAt)}</span>
                    <span>{historyShortDate(chartPoints[chartPoints.length - 1].measuredAt ?? chartPoints[chartPoints.length - 1].createdAt)}</span>
                  </div>
                )}
              </section>
              <div className="summary-grid history-summary">
                <StatCard title="Rata-rata" value={average ? `${average.systolic ?? '-'}/${average.diastolic ?? '-'}` : 'Belum ada'} unit={average ? 'mmHg' : ''} color="mint-card" />
                <StatCard title="Tertinggi" value={highest ? `${highest.systolic ?? '-'}/${highest.diastolic ?? '-'}` : 'Belum ada'} unit={highest ? 'mmHg' : ''} color="sky-card" />
                <StatCard title="Terendah" value={lowest ? `${lowest.systolic ?? '-'}/${lowest.diastolic ?? '-'}` : 'Belum ada'} unit={lowest ? 'mmHg' : ''} color="butter-card" />
              </div>
              <section className="history-list">
                <div className="history-list-heading">
                  <h2>Catatan pengukuran</h2>
                  <span>{recentPoints.length}</span>
                </div>
                <div className="history-rows">
                  {recentPoints.map((record, index) => (
                    <article className="history-row card" key={record.id ?? `${record.measuredAt ?? record.createdAt ?? 'record'}-${index}`}>
                      <div className="history-row-main">
                        <time className="history-date">{historyDateTime(record.measuredAt ?? record.createdAt)}</time>
                        <strong className="history-reading">{record.systolic}/{record.diastolic}<small>mmHg</small></strong>
                        {(typeof record.pulse === 'number' || typeof record.note === 'string') && (
                          <span className="history-detail">
                            {typeof record.pulse === 'number' ? `Nadi ${record.pulse} kali/menit` : ''}
                            {typeof record.pulse === 'number' && typeof record.note === 'string' ? ' · ' : ''}
                            {typeof record.note === 'string' ? record.note : ''}
                          </span>
                        )}
                      </div>
                      <span className={`category-chip ${bpCategoryClass(record.category)}`}>{bpCategoryLabel(record.category)}</span>
                    </article>
                  ))}
                </div>
              </section>
                </>
              ) : (
                <section className="card history-empty">
                  <span className="history-empty-icon" aria-hidden="true">＋</span>
                  <h2>Belum ada catatan tensi</h2>
                  <p>Catat hasil pengukuran untuk mulai melihat grafik dan riwayat Anda.</p>
                  <button type="button" className="button button-primary" onClick={onAdd}>Catat tensi</button>
                </section>
              )}
            </>
          )}
        </>
      )}
    </>
  )
}

function StatCard({ title, value, unit, color }: { title: string; value: string; unit: string; color: string }) {
  return <section className={`stat-card card ${color}`}><span>{title}</span><strong>{value}</strong>{unit && <span>{unit}</span>}</section>
}

function EducationScreen({ medications, onOpenMeds }: { medications: Medication[]; onOpenMeds: () => void }) {
  const [tab, setTab] = useState<'hypertension' | 'groups' | 'interactions'>('hypertension')
  const [expanded, setExpanded] = useState(-1)
  const [selectedKeys, setSelectedKeys] = useState<string[]>([])
  const [showConsultationList, setShowConsultationList] = useState(false)
  const groups = drugInfo.groups.filter((group) =>
    !Object.values(group).some((value) => typeof value === 'string' && value.startsWith('TODO:')))
  const currentMedications = medications.filter((medication) => medication.active !== false)
  const medicationKey = (medication: Medication, index: number) =>
    medication.id ?? `${medication.name ?? 'obat'}-${index}`
  const selectedMedications = currentMedications.filter((medication, index) =>
    selectedKeys.includes(medicationKey(medication, index)))

  const toggleMedication = (key: string) => {
    setShowConsultationList(false)
    setSelectedKeys((current) => current.includes(key)
      ? current.filter((selectedKey) => selectedKey !== key)
      : [...current, key])
  }

  return (
    <>
      <PageHeader title="Edukasi & Cek Interaksi" />
      <p className="education-subtitle">Referensi obat dan alat bantu untuk berdiskusi dengan apoteker.</p>
      <section className="education-boundary">
        <span className="education-boundary-icon" aria-hidden="true">i</span>
        <div>
          <h2>Informasi & batasan medis</h2>
          <p>{drugInfo.notice}</p>
        </div>
      </section>
      <div className="segmented education-tabs" role="tablist" aria-label="Pilih materi edukasi">
        <button type="button" role="tab" aria-selected={tab === 'hypertension'} className={tab === 'hypertension' ? 'segment-selected' : ''} onClick={() => setTab('hypertension')}>Hipertensi</button>
        <button type="button" role="tab" aria-selected={tab === 'groups'} className={tab === 'groups' ? 'segment-selected' : ''} onClick={() => setTab('groups')}>Golongan obat</button>
        <button type="button" role="tab" aria-selected={tab === 'interactions'} className={tab === 'interactions' ? 'segment-selected' : ''} onClick={() => setTab('interactions')}>Interaksi</button>
      </div>

      {tab === 'hypertension' ? (
        <HypertensionEducation />
      ) : tab === 'groups' ? (
        <section id="education-groups-panel" className="education-content" role="tabpanel">
          {groups.length ? (
            <>
              <p className="education-groups-hint">Pilih golongan untuk melihat fungsi, efek samping, dan tips penggunaannya.</p>
              <div className="info-list">
                {groups.map((group, index) => (
                  <section className="info-card card" key={`${group.name}-${index}`}>
                    <button type="button" className="info-toggle" aria-expanded={expanded === index} onClick={() => setExpanded(expanded === index ? -1 : index)}>
                      <div className="info-toggle-copy">
                        <strong>{group.name}</strong>
                        <small>{group.examples}</small>
                      </div>
                      <span className="info-toggle-indicator" aria-hidden="true">{expanded === index ? '−' : '+'}</span>
                    </button>
                    {expanded === index && (
                      <div className="info-fields">
                        <InfoField title="Kegunaan" value={group.uses} />
                        <InfoField title="Cara kerja obat" value={group.function} />
                        <InfoField title="Efek samping umum" value={group.commonSideEffects} />
                        <InfoField title="Tips konsumsi tepat" value={group.howToTake} />
                        <InfoField title="Kapan perlu konsultasi ke dokter" value={group.whenToSeekHelp} />
                        <div className="info-source">
                          <strong>Sumber:</strong>
                          {group.sources.map((source) => (
                            <a key={source.url} href={source.url} target="_blank" rel="noreferrer">{source.label}</a>
                          ))}
                        </div>
                      </div>
                    )}
                  </section>
                ))}
              </div>
            </>
          ) : (
            <section className="education-empty card">
              <span className="education-empty-icon" aria-hidden="true">＋</span>
              <h2>Materi edukasi sedang disiapkan</h2>
              <p>Informasi golongan obat akan ditampilkan setelah dilengkapi dengan rujukan resmi dan ditinjau tenaga kesehatan.</p>
            </section>
          )}
        </section>
      ) : (
        <section id="education-interactions-panel" className="education-content" role="tabpanel">
          <div className="interaction-warning">
            <span className="interaction-warning-icon" aria-hidden="true">!</span>
            <div>
              <h2>Pemeriksaan otomatis belum tersedia</h2>
              <p>TensiKu belum memiliki basis data interaksi obat yang tervalidasi. Tidak adanya peringatan bukan berarti kombinasi obat aman.</p>
            </div>
          </div>
          <p className="interaction-instruction">Pilih obat yang ingin Anda tanyakan kepada apoteker:</p>
          {currentMedications.length ? (
            <>
              <div className="interaction-medication-list">
                {currentMedications.map((medication, index) => {
                  const key = medicationKey(medication, index)
                  const selected = selectedKeys.includes(key)
                  return (
                    <label className={`interaction-medication${selected ? ' interaction-medication-selected' : ''}`} key={key}>
                      <input type="checkbox" checked={selected} onChange={() => toggleMedication(key)} />
                      <span>
                        <strong>{medication.name || 'Nama obat tidak tersedia'}</strong>
                        {medication.strength && <small>{medication.strength}</small>}
                      </span>
                    </label>
                  )
                })}
              </div>
              <button
                type="button"
                className="button button-dark interaction-list-button"
                disabled={!selectedMedications.length}
                onClick={() => setShowConsultationList(true)}
              >
                Siapkan daftar untuk apoteker
              </button>
              {showConsultationList && selectedMedications.length > 0 && (
                <section className="consultation-list card" aria-live="polite">
                  <h2>Daftar obat untuk konsultasi</h2>
                  <ul>
                    {selectedMedications.map((medication, index) => (
                      <li key={medication.id ?? `${medication.name ?? 'obat'}-${index}`}>
                        <strong>{medication.name || 'Nama obat tidak tersedia'}</strong>
                        {medication.strength && `, ${medication.strength}`}
                      </li>
                    ))}
                  </ul>
                  <p>Sertakan juga obat bebas, vitamin, suplemen, dan produk herbal saat berkonsultasi.</p>
                </section>
              )}
            </>
          ) : (
            <section className="education-empty card">
              <h2>Belum ada obat tersimpan</h2>
              <p>Tambahkan jadwal obat Anda untuk menyiapkan daftar yang bisa dibawa saat konsultasi.</p>
              <button type="button" className="button button-outline" onClick={onOpenMeds}>Buka jadwal obat</button>
            </section>
          )}
        </section>
      )}
    </>
  )
}

function HypertensionEducation() {
  const [expanded, setExpanded] = useState(0)
  return (
    <section className="education-content hypertension-content" aria-label="Edukasi hipertensi">
      <section className="hypertension-intro card">
        <span className="hypertension-eyebrow">Kenali kondisi Anda</span>
        <h2>Memahami hipertensi</h2>
        <p>{hypertensionInfo.introduction}</p>
      </section>
      <p className="education-groups-hint">Buka topik untuk membaca penjelasan dan langkah yang bisa dibicarakan saat kontrol.</p>
      <div className="info-list">
        {hypertensionInfo.topics.map((topic, index) => (
          <section className="info-card card hypertension-topic" key={topic.title}>
            <button
              type="button"
              className="info-toggle"
              aria-expanded={expanded === index}
              onClick={() => setExpanded(expanded === index ? -1 : index)}
            >
              <strong>{topic.title}</strong>
              <span className="info-toggle-indicator" aria-hidden="true">{expanded === index ? '−' : '+'}</span>
            </button>
            {expanded === index && <p className="hypertension-topic-body">{topic.body}</p>}
          </section>
        ))}
      </div>
      <section className="hypertension-sources card">
        <h3>Sumber bacaan</h3>
        {hypertensionInfo.sources.map((source) => (
          <a key={source.url} href={source.url} target="_blank" rel="noreferrer">{source.label}</a>
        ))}
        <p>{hypertensionInfo.notice}</p>
      </section>
    </section>
  )
}

function InfoField({ title, value }: { title: string; value: string }) {
  return <div><h3>{title}</h3><p>{value}</p></div>
}

function ProfileScreen({ profile, authenticated, onLogin, onLogout, remindersEnabled, canUseReminders, onReminderToggle, currentYear, onProfileChange, onDelete }: {
  profile: UserProfile | null
  authenticated: boolean
  onLogin: () => void
  onLogout: () => void | Promise<void>
  remindersEnabled: boolean
  canUseReminders: boolean
  onReminderToggle: (enabled: boolean) => void
  currentYear: number
  onProfileChange: (profile: UserProfile) => void
  onDelete: () => void
}) {
  const [name, setName] = useState(profile?.name ?? '')
  const [whatsapp, setWhatsapp] = useState(profile?.whatsapp ?? '')
  const [birthYear, setBirthYear] = useState(profile?.birthYear ? String(profile.birthYear) : '')
  const [gender, setGender] = useState(profile?.gender ?? '')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true)
    setMessage('')
    try {
      const updatedProfile = await apiRequest<UserProfile>('/me', {
        method: 'PATCH',
        body: JSON.stringify({
          name: name.trim(),
          ...(whatsapp.trim() ? { whatsapp: whatsapp.trim() } : {}),
          ...(birthYear ? { birthYear: Number(birthYear) } : {}),
          ...(gender ? { gender } : {}),
        }),
      })
      onProfileChange({
        ...(profile ?? {}),
        ...(isRecord(updatedProfile) ? updatedProfile : {}),
        name: name.trim(),
        ...(whatsapp.trim() ? { whatsapp: whatsapp.trim() } : {}),
        ...(birthYear ? { birthYear: Number(birthYear) } : {}),
        ...(gender ? { gender } : {}),
      })
      setMessage('Profil berhasil diperbarui.')
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : 'Profil belum dapat diperbarui.')
    } finally {
      setSaving(false)
    }
  }
  return (
    <>
      <PageHeader title="Profil" />
      {!authenticated ? <EmptyState title="Profil akun" text="Masuk untuk mengatur data dan preferensi." action="Masuk atau daftar" onAction={onLogin} /> : (
        <>
          <div className="profile-identity card">
            <div className="avatar">{displayName(profile).slice(0, 1).toUpperCase()}</div>
            <div><h2>{name || displayName(profile)}</h2><p>{profile?.email || 'E-mail akun'}</p></div>
          </div>
          <form className="form-stack profile-form card" onSubmit={(event) => void save(event)}>
            <h2>Data dasar</h2>
            <label className="field-label">Nama<input required value={name} onChange={(event) => setName(event.target.value)} /></label>
            <label className="field-label">Nomor WhatsApp (opsional untuk akun lama)<input type="tel" inputMode="tel" autoComplete="tel" value={whatsapp} onChange={(event) => setWhatsapp(event.target.value)} placeholder="08xx atau +62..." /></label>
            <label className="field-label">Tahun lahir (opsional)<input type="number" min="1900" max={currentYear} value={birthYear} onChange={(event) => setBirthYear(event.target.value)} placeholder="Tahun" /></label>
            <label className="field-label">Jenis kelamin (opsional)<input value={gender} onChange={(event) => setGender(event.target.value)} placeholder="Opsional" /></label>
            <button className="button button-dark" disabled={saving}>{saving ? 'Menyimpan…' : 'Simpan profil'}</button>
            {message && <p role="status" className="inline-feedback">{message}</p>}
          </form>
          <section className="card preference-card">
            <h2>Pengingat obat</h2>
            <label className="alarm-toggle">
              <span>Alarm pengingat obat</span>
              <input
                type="checkbox"
                role="switch"
                checked={remindersEnabled}
                disabled={!canUseReminders}
                onChange={(event) => onReminderToggle(event.target.checked)}
              />
            </label>
            <p>{canUseReminders ? 'Pengingat dibuat dari jadwal yang Anda atur.' : 'Alarm tersedia setelah aplikasi dipasang di Android.'}</p>
          </section>
          <button type="button" className="button button-danger-outline" onClick={onDelete}>Hapus akun dan semua data</button>
          <button type="button" className="button button-outline" onClick={() => void onLogout()}>Keluar</button>
        </>
      )}
    </>
  )
}

function EmptyState({ title, text, action, onAction }: { title: string; text: string; action: string; onAction: () => void }) {
  return (
    <section className="empty-state card">
      <div className="empty-mark" aria-hidden="true"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="18" /><path d="M24 15v18M15 24h18" /></svg></div>
      <h2>{title}</h2>
      <p>{text}</p>
      <button type="button" className="button button-dark" onClick={onAction}>{action}</button>
    </section>
  )
}

function DangerScreen({ record, onHome }: { record: BloodPressureRecord | null; onHome: () => void }) {
  const reading = typeof record?.systolic === 'number' && typeof record.diastolic === 'number'
    ? `${record.systolic}/${record.diastolic}`
    : null
  return (
    <section className="danger-screen" aria-labelledby="danger-title">
      <div className="danger-content">
        <div className="danger-icon" aria-hidden="true">!</div>
        <p className="danger-eyebrow">Peringatan</p>
        <h1 id="danger-title">Perlu perhatian segera</h1>
        {reading && <p className="danger-reading">{reading}<span> mmHg</span></p>}
        <span className="category-chip category-danger">{bpCategoryLabel(record?.category ?? 'BAHAYA')}</span>
        <div className="danger-message" role="alert">
          Tekanan darah sangat tinggi atau ada gejala berat. Segera ke IGD atau hubungi layanan darurat.
        </div>
        {record?.hasSevereSymptoms && <p className="danger-symptom">Gejala berat ditandai pada catatan ini.</p>}
        <a className="button danger-call" href="tel:112">Hubungi 112</a>
        <a className="button danger-maps" href="https://www.google.com/maps/search/?api=1&query=IGD+terdekat" target="_blank" rel="noreferrer">Cari IGD terdekat</a>
        <button type="button" className="button danger-back" onClick={onHome}>Kembali ke Beranda</button>
        <p className="disclaimer">TensiKu tidak mendiagnosis dan tidak menggantikan tenaga kesehatan.</p>
      </div>
    </section>
  )
}

export default App
