import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'

export interface ReminderMedication {
  id: string
  times: string[]
  active: boolean
}

export type ReminderScheduleResult =
  | 'scheduled'
  | 'inexact'
  | 'permission-required'
  | 'unsupported'

export async function requestReminderPermissions(): Promise<{
  notificationsGranted: boolean
  exactAlarmsGranted: boolean
}> {
  if (Capacitor.getPlatform() !== 'android') {
    return { notificationsGranted: false, exactAlarmsGranted: false }
  }

  let notificationPermission = await LocalNotifications.checkPermissions()
  if (notificationPermission.display !== 'granted') {
    notificationPermission = await LocalNotifications.requestPermissions()
  }
  if (notificationPermission.display !== 'granted') {
    return { notificationsGranted: false, exactAlarmsGranted: false }
  }

  let exactPermission = await LocalNotifications.checkExactNotificationSetting()
  if (exactPermission.exact_alarm !== 'granted') {
    exactPermission = await LocalNotifications.changeExactNotificationSetting()
  }

  return {
    notificationsGranted: true,
    exactAlarmsGranted: exactPermission.exact_alarm === 'granted',
  }
}

export async function scheduleMedicationReminders(
  medications: ReminderMedication[],
): Promise<ReminderScheduleResult> {
  if (Capacitor.getPlatform() !== 'android') return 'unsupported'

  const permission = await LocalNotifications.checkPermissions()
  if (permission.display !== 'granted') return 'permission-required'

  const exactPermission = await LocalNotifications.checkExactNotificationSetting()
  const exactAlarmsGranted = exactPermission.exact_alarm === 'granted'
  const notifications = medications
    .filter((medication) => medication.active && medication.id)
    .flatMap((medication) =>
      medication.times.map((time) => {
        const match = time.match(/^([01]\d|2[0-3]):([0-5]\d)$/)
        if (!match) throw new Error('Jadwal obat memiliki format waktu yang tidak valid.')
        const [, hourText, minuteText] = match
        return {
          id: notificationId(`${medication.id}:${time}`),
          title: 'Pengingat obat',
          body: 'Saatnya mengikuti jadwal obat yang sudah Anda atur.',
          schedule: {
            on: { hour: Number(hourText), minute: Number(minuteText) },
            every: 'day' as const,
            allowWhileIdle: true,
          },
          isExactNotification: exactAlarmsGranted,
        }
      }),
    )

  await LocalNotifications.cancelAll()
  if (notifications.length === 0) return 'scheduled'

  const result = await LocalNotifications.schedule({ notifications })
  return result.warning || !exactAlarmsGranted ? 'inexact' : 'scheduled'
}

export async function cancelMedicationReminders(): Promise<void> {
  if (Capacitor.getPlatform() === 'android') {
    await LocalNotifications.cancelAll()
  }
}

function notificationId(value: string): number {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash = Math.imul(hash ^ value.charCodeAt(index), 16777619)
  }
  return 1_000_000_000 + ((hash >>> 0) % 1_000_000_000)
}
