/**
 * Mini test (README §8.8, Faz 6.4–6.5). Bir ekranda bir soru: soru metni Literata 21, seçenekler
 * zeminde köşeli levhalar. Cevap verilince doğru seçenek `dew` kenar ve onay ikonuyla, seçilen
 * yanlış seçenek `lamp` kenar ve çarpı ikonuyla gösterilir; altında açıklama. Cevaplar telefona
 * yazılır (internetsiz çalışır). Sonuç ekranı: puan, soru bazında özet, "Yanlışları karta çevir".
 *
 * "Kaynağı dinle" (S2, Faz 7.1): telefondaki ses dosyası varsa açıklamanın altında görünür.
 */
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, MathText, Slab } from '@/design/components';
import { haptic } from '@/design/haptics';
import { Icon } from '@/design/icons';
import { Body, BodyStrong, Caption, Title, UI } from '@/design/text';
import { forFontScale, type } from '@/design/type';
import { color, radius, space, touch } from '@/design/tokens';
import { localDb } from '@/features/background';
import { stopAudioClip } from '@/features/audio/player';
import { correctText, isCorrect, score, type Answer, type QuizItem } from '@/features/quiz/answer';
import { loadQuiz, mistakesToCards, recordAttempt, type QuizScope } from '@/features/quiz/store';
import { fill, strings } from '@/i18n';
import { ListenButton } from '@/screens/shared/listen-button';
import { useConnection } from '@/state/connection';

const t = strings.quiz;

export type { QuizScope } from '@/features/quiz/store';

export function QuizScreen({ scope }: { scope: QuizScope }) {
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<QuizItem[] | null>(null);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let alive = true;
    loadQuiz(localDb, scope).then((qs) => alive && setItems(qs));
    return () => {
      alive = false;
      stopAudioClip();
    };
  }, [scope, round]);

  function restart() {
    setAnswers([]);
    setIndex(0);
    setItems(null);
    setRound((r) => r + 1);
  }

  const item = items?.[index];
  const answer = item ? answers.find((a) => a.itemId === item.id) : undefined;
  const finished = !!items && items.length > 0 && index >= items.length;

  async function choose(chosen: string) {
    if (!item || answer) return;
    const a: Answer = { itemId: item.id, chosen, correct: isCorrect(item, chosen) };
    setAnswers((prev) => [...prev, a]);
    haptic(a.correct ? 'correct' : 'wrong');
    await recordAttempt(localDb, item, a).catch(() => undefined);
  }

  return (
    <ScrollView
      style={styles.root}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + space.lg, paddingBottom: insets.bottom + space.xxl },
      ]}
    >
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        >
          <UI tone="accent">{t.back}</UI>
        </Pressable>
        {items && items.length > 0 && !finished && (
          <UI tone="muted">{fill(t.progress, { i: index + 1, n: items.length })}</UI>
        )}
      </View>

      {items && items.length === 0 && <Body tone="muted">{t.empty}</Body>}

      {item && (
        <QuestionView
          key={item.id}
          item={item}
          answer={answer}
          onChoose={choose}
          last={index === (items?.length ?? 0) - 1}
          onNext={() => {
            stopAudioClip();
            setIndex((i) => i + 1);
          }}
        />
      )}

      {finished && items && <Results items={items} answers={answers} onRetake={restart} />}
    </ScrollView>
  );
}

function QuestionView({
  item,
  answer,
  onChoose,
  last,
  onNext,
}: {
  item: QuizItem;
  answer: Answer | undefined;
  onChoose: (chosen: string) => void;
  last: boolean;
  onNext: () => void;
}) {
  const { fontScale } = useWindowDimensions();
  const [typed, setTyped] = useState('');
  const options = item.type === 'cloze' ? null : (item.options ?? []);

  return (
    <View style={styles.question}>
      <MathText text={item.prompt} variant="question" />

      {options ? (
        <View style={styles.options} accessibilityRole="radiogroup">
          {options.map((text, i) => {
            const chosen = answer?.chosen === String(i);
            const right = answer && i === item.correctIndex;
            const wrong = answer && chosen && !answer.correct;
            return (
              <Pressable
                key={i}
                accessibilityRole="radio"
                accessibilityState={{ selected: chosen, disabled: !!answer }}
                accessibilityLabel={right ? `${text}, ${t.correct}` : wrong ? `${text}, ${t.wrong}` : text}
                disabled={!!answer}
                onPress={() => onChoose(String(i))}
                style={({ pressed }) => [
                  styles.option,
                  right && styles.right,
                  wrong && styles.wrong,
                  pressed && styles.pressed,
                ]}
              >
                <Body style={styles.optionText}>{text}</Body>
                {right && <Icon name="check" color={color.dew} />}
                {wrong && <Icon name="cross" color={color.lamp} />}
              </Pressable>
            );
          })}
        </View>
      ) : (
        <View style={styles.options}>
          <TextInput
            accessibilityLabel={t.answerHint}
            value={answer ? answer.chosen : typed}
            onChangeText={setTyped}
            editable={!answer}
            placeholder={t.answerHint}
            placeholderTextColor={color.chalkMuted}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="done"
            onSubmitEditing={() => typed.trim() && onChoose(typed)}
            style={[
              styles.input,
              forFontScale(type.body, fontScale),
              answer && (answer.correct ? styles.right : styles.wrong),
            ]}
          />
          {!answer && <Button label={t.check} primary disabled={!typed.trim()} onPress={() => onChoose(typed)} />}
          {answer && (
            <View style={styles.verdict} accessibilityLiveRegion="polite">
              <Icon name={answer.correct ? 'check' : 'cross'} color={answer.correct ? color.dew : color.lamp} />
              <UI tone={answer.correct ? 'accent' : 'attention'}>
                {answer.correct ? t.correct : fill(t.rightAnswer, { a: correctText(item) })}
              </UI>
            </View>
          )}
        </View>
      )}

      {answer && (
        <View style={styles.explain} accessibilityLiveRegion="polite">
          <BodyStrong tone={answer.correct ? 'accent' : 'attention'}>{answer.correct ? t.correct : t.wrong}</BodyStrong>
          <MathText text={item.explanation} tone="muted" />
          {item.sourceIds && item.sourceIds.length > 0 && (
            <ListenButton
              clipKey={`quiz:${item.id}`}
              sessionId={item.sessionId}
              target={{ sourceIds: item.sourceIds }}
            />
          )}
          <Button label={last ? t.results : t.next} primary onPress={onNext} />
        </View>
      )}
    </View>
  );
}

type Convert = { kind: 'idle' } | { kind: 'busy' } | { kind: 'done'; n: number } | { kind: 'error' };

function Results({ items, answers, onRetake }: { items: QuizItem[]; answers: Answer[]; onRetake: () => void }) {
  const api = useConnection((s) => s.api);
  const { right, total, wrongIds } = score(answers);
  const [convert, setConvert] = useState<Convert>({ kind: 'idle' });

  async function toCards() {
    if (!api) {
      setConvert({ kind: 'error' });
      return;
    }
    setConvert({ kind: 'busy' });
    try {
      setConvert({ kind: 'done', n: await mistakesToCards(api, localDb, wrongIds) });
    } catch {
      haptic('error');
      setConvert({ kind: 'error' });
    }
  }

  return (
    <View style={styles.results}>
      <Title accessibilityRole="header">{fill(t.score, { right, total })}</Title>
      {wrongIds.length === 0 && <Body tone="accent">{t.perfect}</Body>}

      {wrongIds.length > 0 && (
        <View style={styles.convert}>
          {convert.kind === 'done' ? (
            <UI tone="accent" accessibilityLiveRegion="polite">
              {fill(t.toCardsDone, { n: convert.n })}
            </UI>
          ) : (
            <Button label={t.toCards} primary busy={convert.kind === 'busy'} onPress={toCards} />
          )}
          {convert.kind === 'error' && (
            <Caption tone="error" accessibilityLiveRegion="polite">
              {t.toCardsOffline}
            </Caption>
          )}
        </View>
      )}

      <View style={styles.summary}>
        {items.map((q, i) => {
          const a = answers.find((x) => x.itemId === q.id);
          const ok = !!a?.correct;
          return (
            <Slab key={q.id}>
              <View style={styles.summaryRow}>
                <Icon name={ok ? 'check' : 'cross'} color={ok ? color.dew : color.lamp} />
                <View style={styles.summaryText}>
                  <Body>{`${i + 1}. ${q.prompt}`}</Body>
                  {!ok && <Caption tone="muted">{fill(t.rightAnswer, { a: correctText(q) })}</Caption>}
                </View>
              </View>
            </Slab>
          );
        })}
      </View>

      <View style={styles.actions}>
        <Button label={t.retake} onPress={onRetake} />
        <Button label={t.finish} onPress={() => router.back()} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.night.base },
  content: { paddingHorizontal: space.lg, gap: space.xl },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: touch.min },
  back: { minHeight: touch.min, justifyContent: 'center', paddingRight: space.lg },
  pressed: { opacity: 0.7 },
  question: { gap: space.xl },
  options: { gap: space.md },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: touch.min,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.slab,
    borderWidth: 1,
    borderColor: color.night.glow,
    backgroundColor: color.night.rim,
  },
  optionText: { flex: 1 },
  right: { borderColor: color.dew, borderWidth: 2 },
  wrong: { borderColor: color.lamp, borderWidth: 2 },
  input: {
    minHeight: touch.min,
    paddingHorizontal: space.lg,
    borderRadius: radius.slab,
    borderWidth: 1,
    borderColor: color.night.glow,
    backgroundColor: color.night.rim,
    color: color.chalk,
  },
  verdict: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  explain: { gap: space.md },
  results: { gap: space.xl },
  convert: { gap: space.sm },
  summary: { gap: space.md },
  summaryRow: { flexDirection: 'row', gap: space.md },
  summaryText: { flex: 1, gap: space.xs },
  actions: { gap: space.md },
});
