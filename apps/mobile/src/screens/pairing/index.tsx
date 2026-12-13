/**
 * Eşleştirme ekranı (README §8.1): gök tam ekran, ufuk çok aşağıda. İki eylem: "QR kodu tara"
 * (expo-camera) ve "Adresi elle gir". Elle girişte ufuk yükselir, form gece zemininde durur.
 * Başarılı eşleşmede ufuk Kayıt yüksekliğine çıkar ve ana ekrana geçilir.
 */
import Constants from 'expo-constants';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Connection } from '@/api/client';
import { Horizon, Sky, useSkyColors } from '@/design/components';
import { spring } from '@/design/motion';
import { Body, Caption, Display, UI } from '@/design/text';
import { color, horizon, radius, space, touch } from '@/design/tokens';
import { forFontScale, type } from '@/design/type';
import { checkTransport, PairingError, parseManual, parseQr, type PairingProblem } from '@/features/pairing/pairing';
import { strings } from '@/i18n';
import { createLogger } from '@/lib/logger';
import { useConnection } from '@/state/connection';

const t = strings.pairing;
const log = createLogger('pairing');
const allowCleartext = Constants.expoConfig?.extra?.allowCleartext === true;

/** Eşleştirmede ufuk: seçim ekranında çok aşağıda, elle girişte form sığacak kadar yukarıda. */
const STOP = { choose: 0.86, scan: 0.86, manual: 0.42, paired: horizon.record } as const;
/**
 * Elle girişte klavye açılınca ufuk çalışma durağına çıkar: zemin klavyenin üstünde alan bulur,
 * gökteki başlık `shrink` ile küçülür. (API 24 emülatöründe klavye kod alanını ve "Bağlan"ı
 * örtüyordu; sabit yükseklikli zeminde `KeyboardAvoidingView` tek başına yetmiyor.)
 */
const TYPING_STOP = horizon.study;
/** Ufkun yükselişi görünsün diye geçişten önce beklenen süre. */
const RISE_MS = 450;

type Mode = keyof typeof STOP;

export function PairingScreen() {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const sky = useSkyColors();
  const pair = useConnection((s) => s.pair);
  const [mode, setMode] = useState<Mode>('choose');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<PairingProblem | null>(null);
  const [address, setAddress] = useState('');
  const [token, setToken] = useState('');
  const scanned = useRef(false);
  const y = useSharedValue(height * STOP.choose);
  const keyboard = useKeyboardOpen();
  const stop = mode === 'manual' && keyboard ? TYPING_STOP : STOP[mode];

  useEffect(() => {
    y.value = withSpring(height * stop, spring.horizon);
  }, [stop, height, y]);

  useEffect(() => {
    if (mode !== 'paired') return;
    const id = setTimeout(() => router.replace('/'), RISE_MS);
    return () => clearTimeout(id);
  }, [mode]);

  const groundStyle = useAnimatedStyle(() => ({ top: y.value }));
  const skyStyle = useAnimatedStyle(() => ({ height: y.value }));

  async function connect(build: () => Connection) {
    setProblem(null);
    let conn: Connection;
    try {
      conn = build();
      checkTransport(conn, allowCleartext);
    } catch (e) {
      setProblem(e instanceof PairingError ? e.problem : 'server_error');
      scanned.current = false;
      return;
    }
    setBusy(true);
    try {
      await pair(conn);
      setMode('paired');
    } catch (e) {
      log.warn('eşleştirme başarısız', e instanceof PairingError ? e.problem : e);
      setProblem(e instanceof PairingError ? e.problem : 'server_error');
      scanned.current = false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.root}>
      <Sky horizonY={y} />
      <Animated.View style={[styles.sky, { paddingTop: insets.top + space.xxl }, skyStyle]}>
        <Display color={sky.text} shrink>
          {t.title}
        </Display>
        {mode === 'choose' && (
          <View style={styles.actions}>
            <SkyButton label={t.scan} onPress={() => setMode('scan')} />
            <SkyButton label={t.manual} onPress={() => setMode('manual')} />
          </View>
        )}
        {mode === 'scan' && (
          <Scanner
            onData={(data) => {
              if (scanned.current || busy) return;
              scanned.current = true;
              connect(() => parseQr(data));
            }}
            onCancel={() => {
              setProblem(null);
              setMode('choose');
            }}
          />
        )}
      </Animated.View>

      <Animated.View style={[styles.ground, { paddingBottom: insets.bottom + space.lg }, groundStyle]}>
        <Horizon busy={busy} />
        <KeyboardAvoidingView behavior="padding" style={styles.groundFill}>
          <ScrollView contentContainerStyle={styles.groundContent} keyboardShouldPersistTaps="handled">
            {busy && (
              <View style={styles.row}>
                <ActivityIndicator color={color.dew} />
                <UI tone="muted">{t.checking}</UI>
              </View>
            )}
            {problem && (
              <Body tone="error" accessibilityLiveRegion="polite">
                {t.problems[problem]}
              </Body>
            )}
            {mode === 'manual' && (
              <>
                <Field label={t.address} hint={t.addressHint} value={address} onChangeText={setAddress} keyboardType="url" />
                <Field label={t.token} hint={t.tokenHint} value={token} onChangeText={setToken} secure />
                <View style={styles.row}>
                  <GroundButton
                    label={t.connect}
                    primary
                    disabled={busy}
                    onPress={() => connect(() => parseManual(address, token))}
                  />
                  <GroundButton
                    label={t.cancel}
                    onPress={() => {
                      setProblem(null);
                      setMode('choose');
                    }}
                  />
                </View>
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </Animated.View>
    </View>
  );
}

function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return open;
}

function Scanner({ onData, onCancel }: { onData: (data: string) => void; onCancel: () => void }) {
  const [permission, request] = useCameraPermissions();
  if (!permission) return null;
  if (!permission.granted) {
    return (
      <View style={styles.actions}>
        <View style={styles.pillNote}>
          <UI tone="sky">{t.cameraNeeded}</UI>
        </View>
        <SkyButton label={t.allowCamera} onPress={request} />
        <SkyButton label={t.cancel} onPress={onCancel} />
      </View>
    );
  }
  return (
    <View style={styles.actions}>
      <View style={styles.cameraFrame}>
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={({ data }) => onData(data)}
        />
      </View>
      <View style={styles.pillNote}>
        <UI tone="sky">{t.scanHint}</UI>
      </View>
      <SkyButton label={t.cancel} onPress={onCancel} />
    </View>
  );
}

/** Gökteki eylem: hap biçimi, açık dolgu üstünde koyu metin (gökteki küçük metin kuralı). */
function SkyButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.skyButton, pressed && styles.pressed]}
    >
      <UI tone="sky">{label}</UI>
    </Pressable>
  );
}

function GroundButton({
  label,
  onPress,
  primary = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.groundButton,
        primary && styles.groundPrimary,
        (pressed || disabled) && styles.pressed,
      ]}
    >
      <UI tone={primary ? 'sky' : 'night'}>{label}</UI>
    </Pressable>
  );
}

function Field({
  label,
  hint,
  value,
  onChangeText,
  secure = false,
  keyboardType = 'default',
}: {
  label: string;
  hint: string;
  value: string;
  onChangeText: (v: string) => void;
  secure?: boolean;
  keyboardType?: 'default' | 'url';
}) {
  const { fontScale } = useWindowDimensions();
  return (
    <View style={styles.field}>
      <Caption tone="muted">{label}</Caption>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={hint}
        placeholderTextColor={color.chalkMuted}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType={keyboardType}
        secureTextEntry={secure}
        style={[styles.input, forFontScale(type.ui, fontScale)]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.night.base },
  sky: { position: 'absolute', left: 0, right: 0, top: 0, paddingHorizontal: space.lg, gap: space.xl },
  actions: { gap: space.md, alignItems: 'flex-start' },
  ground: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: color.night.base },
  groundFill: { flex: 1 },
  groundContent: { padding: space.lg, gap: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  skyButton: {
    minHeight: touch.min,
    paddingHorizontal: space.xl,
    borderRadius: radius.pill,
    backgroundColor: color.sky.horizon,
    justifyContent: 'center',
  },
  pillNote: {
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
    backgroundColor: color.sky.horizon,
  },
  cameraFrame: {
    alignSelf: 'stretch',
    aspectRatio: 1,
    maxHeight: 320,
    borderRadius: radius.slab,
    overflow: 'hidden',
    backgroundColor: color.night.base,
  },
  groundButton: {
    minHeight: touch.min,
    paddingHorizontal: space.xl,
    borderRadius: radius.slab,
    backgroundColor: color.night.rim,
    justifyContent: 'center',
  },
  groundPrimary: { backgroundColor: color.dew },
  pressed: { opacity: 0.7 },
  field: { gap: space.xs },
  input: {
    color: color.chalk,
    minHeight: touch.min,
    paddingHorizontal: space.lg,
    borderRadius: radius.slab,
    backgroundColor: color.night.rim,
  },
});
