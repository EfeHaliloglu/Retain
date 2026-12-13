/**
 * Yerel bildirimler (Faz 6.7, `expo-notifications`): günlük tekrar hatırlatması (S6) ve ders
 * başlangıcı (S10). İzin yalnızca kullanıcı ayarlardan birini açınca istenir (README §6.8).
 * Plan her seferinde baştan kurulur: hepsi iptal edilir, gerekenler yeniden zamanlanır. Kök
 * düzendeki `useNotifications()` planı açılışta, ön plana dönüşte, ayar değişince ve ilgili
 * tablolar değişince (2 s toplanarak) yeniler; bildirime dokununca ilgili ekran açılır.
 */
import { eq } from 'drizzle-orm';
import { addDatabaseChangeListener } from 'expo-sqlite';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import * as schema from '@/db/schema';
import { localDb } from '@/features/background';
import { dueOutlook } from '@/features/study/store';
import { fill, strings } from '@/i18n';
import { createLogger } from '@/lib/logger';
import { useSettings } from '@/state/settings';

import { classTrigger, reviewReminders } from './plan';

const log = createLogger('notify');
const CHANNEL = 'reminders';
const WATCHED = new Set(['cards', 'card_state', 'schedule_slots', 'courses']);
const COALESCE_MS = 2000;
const t = strings.notify;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

/** İzin ister; verilmezse `false` (ayar kapalı kalır). */
export async function ensurePermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

async function plan(): Promise<void> {
  const s = useSettings.getState();
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!s.reviewReminder && !s.classReminder) return;
  if (!(await Notifications.getPermissionsAsync()).granted) return;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: t.channel,
      importance: AndroidImportance.DEFAULT,
    });
  }
  const now = new Date();
  let n = 0;
  if (s.reviewReminder) {
    const outlook = await dueOutlook(localDb, now, s.newPerDay);
    for (const at of reviewReminders({ now, reminderMin: s.reminderMin, ...outlook })) {
      await Notifications.scheduleNotificationAsync({
        content: { title: t.reviewTitle, body: t.reviewBody, data: { url: '/study' } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
      });
      n++;
    }
  }
  if (s.classReminder) {
    const slots = await localDb
      .select({ weekday: schema.scheduleSlots.weekday, startMin: schema.scheduleSlots.startMin, course: schema.courses.title })
      .from(schema.scheduleSlots)
      .innerJoin(schema.courses, eq(schema.courses.id, schema.scheduleSlots.courseId));
    for (const slot of slots) {
      await Notifications.scheduleNotificationAsync({
        // Kayıt ekranı (Faz 5.3) gelene kadar bildirim açılış ekranını açar.
        content: { title: fill(t.classTitle, { course: slot.course }), body: t.classBody, data: { url: '/' } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.WEEKLY, channelId: CHANNEL, ...classTrigger(slot) },
      });
      n++;
    }
  }
  log.info(`bildirim planı: ${n}`);
}

let chain: Promise<void> = Promise.resolve();

/** Planı yeniler; çağrılar sıraya girer, aynı anda iki plan kurulmaz. */
export function refreshNotifications(): Promise<void> {
  chain = chain.then(plan).catch((e: unknown) => log.warn('bildirim planı kurulamadı', e));
  return chain;
}

export function useNotifications(): void {
  const response = Notifications.useLastNotificationResponse();

  useEffect(() => {
    const url = response?.notification.request.content.data?.url;
    if (typeof url === 'string' && url !== '/') router.push(url as never);
  }, [response]);

  useEffect(() => {
    refreshNotifications();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const later = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(refreshNotifications, COALESCE_MS);
    };
    const db = addDatabaseChangeListener((e) => WATCHED.has(e.tableName) && later());
    const app = AppState.addEventListener('change', (st) => st === 'active' && refreshNotifications());
    const settings = useSettings.subscribe((a, b) => {
      if (
        a.reviewReminder !== b.reviewReminder ||
        a.reminderMin !== b.reminderMin ||
        a.classReminder !== b.classReminder ||
        a.newPerDay !== b.newPerDay
      )
        refreshNotifications();
    });
    return () => {
      if (timer) clearTimeout(timer);
      db.remove();
      app.remove();
      settings();
    };
  }, []);
}
