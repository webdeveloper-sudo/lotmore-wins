import { useEffect, useRef, useState } from 'react';
import { Linking, Modal, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeInUp,
  ZoomIn,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { PARTNER_DELETION_REASONS, type PartnerDeletionReason } from '@lotmorewins/validation';
import apiClient from '../lib/api';
import * as Haptics from '../lib/haptics';
import { describeError, useHome, useWallet } from '../lib/queries';
import { useWalletFormat } from '../lib/wallet-display';
import { setDeletingHere } from '../lib/account-deleted';
import { firstName } from '../lib/format';
import { Button, Glass, Notice, Screen, TopBar, Txt } from '../components/ui';
import { useAuthStore } from '../store/auth-store';
import { colors, fonts, radius, space } from '../theme/tokens';

type Step = 'intro' | 'reasons' | 'confirm' | 'deleting' | 'done';

const REASON_ICON: Record<PartnerDeletionReason, keyof typeof Ionicons.glyphMap> = {
  NO_OUTLETS_NEARBY: 'location-outline',
  OFFERS_NOT_USEFUL: 'pricetag-outline',
  TOO_MANY_NOTIFICATIONS: 'notifications-off-outline',
  PRIVACY: 'shield-outline',
  HARD_TO_USE: 'help-buoy-outline',
  OTHER_ACCOUNT: 'people-outline',
  OTHER: 'chatbubble-ellipses-outline',
};

/** How long "Delete forever" must be held in the confirmation popup. */
const HOLD_MS = 1600;

/**
 * Delete account (App Store guideline 5.1.1(v)): the whole deletion happens here, in the app.
 * 1. What you'll lose: the partner's real wallet balance, referral progress and QR codes.
 * 2. Why you're leaving: optional reasons and a comment (they never block deletion).
 * 3. Confirm: type DELETE, then hold "Delete forever" in the confirmation popup.
 * The server erases the account at once; a goodbye screen follows and "Done" signs out.
 */
export default function DeleteAccountScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const partner = useAuthStore((s) => s.partner);
  const logout = useAuthStore((s) => s.logout);
  const wallet = useWallet();
  const home = useHome();
  const fmt = useWalletFormat();

  const [step, setStep] = useState<Step>('intro');
  const [reasons, setReasons] = useState<PartnerDeletionReason[]>([]);
  const [comment, setComment] = useState('');
  const [typed, setTyped] = useState('');
  const [popup, setPopup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deletedCode, setDeletedCode] = useState<string | null>(null);

  // Leaving this screen without deleting hands sign-out back to the app-wide handler.
  useEffect(() => () => setDeletingHere(false), []);

  const name = firstName(partner?.name) || 'there';
  const balance = wallet.data?.balancePoints ?? 0;
  const referrals = home.data?.referrals;
  const confirmed = typed.trim().toUpperCase() === 'DELETE';

  const toggleReason = (code: PartnerDeletionReason) => {
    void Haptics.selectionAsync();
    setReasons((r) => (r.includes(code) ? r.filter((c) => c !== code) : [...r, code]));
  };

  const deleteNow = async () => {
    setPopup(false);
    setError(null);
    setStep('deleting');
    setDeletingHere(true);
    try {
      const res = await apiClient.deletePartnerAccount({
        confirm: 'DELETE',
        reasons,
        comment: comment.trim() || undefined,
      });
      // Nothing of the old account may refresh behind the goodbye screen.
      await queryClient.cancelQueries();
      setDeletedCode(res.data.partnerCode);
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setStep('done');
    } catch (err) {
      setDeletingHere(false);
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError(describeError(err));
      setStep('confirm');
    }
  };

  const finish = async () => {
    await logout();
    queryClient.clear();
    setDeletingHere(false);
    router.replace('/(auth)/login');
  };

  if (step === 'deleting') return <DeletingView />;
  if (step === 'done') return <GoodbyeView name={name} partnerCode={deletedCode} onDone={finish} />;

  const stepIndex = step === 'intro' ? 0 : step === 'reasons' ? 1 : 2;
  const back = () => {
    setError(null);
    if (step === 'intro') router.back();
    else setStep(step === 'confirm' ? 'reasons' : 'intro');
  };

  const footer =
    step === 'intro' ? (
      <View style={styles.footerStack}>
        <Button
          label="Keep my account"
          onPress={() => router.back()}
          icon={<Ionicons name="heart" size={18} color={colors.textOnGold} />}
        />
        <Button label="Continue to delete" variant="danger" onPress={() => setStep('reasons')} />
      </View>
    ) : step === 'reasons' ? (
      <View style={styles.footerStack}>
        <Button
          label={reasons.length || comment.trim() ? 'Next' : 'Skip and continue'}
          variant="secondary"
          onPress={() => setStep('confirm')}
        />
      </View>
    ) : (
      <View style={styles.footerStack}>
        <Button
          label="Delete my account"
          variant="danger"
          disabled={!confirmed}
          icon={<Ionicons name="trash-outline" size={18} color={colors.danger} />}
          onPress={() => {
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            setPopup(true);
          }}
        />
        <Button label="Keep my account" variant="ghost" onPress={() => router.back()} />
      </View>
    );

  return (
    <>
      <Screen footer={footer}>
        <TopBar title="Delete account" onBack={back} />
        <StepDots index={stepIndex} />

        {step === 'intro' && (
          <Animated.View key="intro" entering={FadeIn.duration(350)}>
            <View style={styles.hero}>
              <SadMark />
              <Txt variant="title" align="center" style={styles.heroTitle}>
                We’re sad to see you go, {name}
              </Txt>
              <Txt variant="body" tone="secondary" align="center">
                Deleting your account is permanent. Here’s what you’ll lose:
              </Txt>
            </View>

            <Glass rounded={radius.lg} style={styles.card}>
              <LossRow
                icon="wallet-outline"
                title={wallet.isLoading ? 'Your wallet balance' : `${fmt.amount(balance)} in your wallet`}
                detail="Your balance can’t be paid out or moved after the account is deleted."
                highlight={balance > 0}
                delay={80}
              />
              <LossRow
                icon="people-outline"
                title={referrals ? `${referrals.total} successful referral${referrals.total === 1 ? '' : 's'}` : 'Your referral progress'}
                detail={
                  referrals?.rewardAvailable
                    ? `Including your unused ${referrals.rewardDiscount}% referral reward.`
                    : 'Progress towards your next referral reward is lost.'
                }
                delay={140}
              />
              <LossRow
                icon="qr-code-outline"
                title="Both of your QR codes"
                detail="Outlets will no longer accept your discount and referral QR codes."
                delay={200}
              />
              <LossRow
                icon="person-remove-outline"
                title="Your profile and history"
                detail="Your name, mobile, email, address, birthday and photo are erased."
                delay={260}
                last
              />
            </Glass>

            <Txt variant="caption" tone="muted" align="center" style={styles.note}>
              Bills you made at outlets are kept without your personal details, as accounting rules require. You can register again later
              with the same mobile number, as a new partner.
            </Txt>
          </Animated.View>
        )}

        {step === 'reasons' && (
          <Animated.View key="reasons" entering={FadeInDown.duration(350)}>
            <Txt variant="heading" style={styles.sectionTitle}>
              Why are you leaving?
            </Txt>
            <Txt variant="small" tone="secondary" style={styles.sectionCopy}>
              Optional. Pick any that apply: it helps us make Lot More Wins better.
            </Txt>
            <View style={styles.chips}>
              {PARTNER_DELETION_REASONS.map((r, i) => {
                const on = reasons.includes(r.code);
                return (
                  <Animated.View key={r.code} entering={FadeInDown.delay(40 * i).duration(300)}>
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={r.label}
                      onPress={() => toggleReason(r.code)}
                      style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && { opacity: 0.85 }]}
                    >
                      <Ionicons
                        name={on ? 'checkmark-circle' : REASON_ICON[r.code]}
                        size={18}
                        color={on ? colors.textOnGold : colors.gold}
                      />
                      <Txt variant="smallMedium" tone={on ? 'onGold' : 'default'} style={styles.chipText}>
                        {r.label}
                      </Txt>
                    </Pressable>
                  </Animated.View>
                );
              })}
            </View>

            {reasons.includes('TOO_MANY_NOTIFICATIONS') && (
              <Animated.View entering={FadeIn.duration(250)}>
                <Glass rounded={radius.lg} style={styles.tip}>
                  <Ionicons name="bulb-outline" size={20} color={colors.gold} />
                  <View style={styles.tipBody}>
                    <Txt variant="smallMedium">Just want fewer notifications?</Txt>
                    <Txt variant="caption" tone="secondary">
                      You can turn them off in your phone’s settings and keep your rewards.
                    </Txt>
                    <Pressable accessibilityRole="button" onPress={() => void Linking.openSettings()} hitSlop={8}>
                      <Txt variant="smallMedium" tone="gold" style={styles.tipLink}>
                        Open notification settings
                      </Txt>
                    </Pressable>
                  </View>
                </Glass>
              </Animated.View>
            )}

            <Txt variant="smallMedium" style={styles.commentLabel}>
              Anything else you’d like to tell us?
            </Txt>
            <TextInput
              value={comment}
              onChangeText={(v) => setComment(v.slice(0, 500))}
              placeholder="Your feedback (optional)"
              placeholderTextColor={colors.textMuted}
              multiline
              textAlignVertical="top"
              style={styles.comment}
              accessibilityLabel="Your feedback (optional)"
            />
            <Txt variant="caption" tone="muted" align="right">
              {comment.length}/500
            </Txt>
          </Animated.View>
        )}

        {step === 'confirm' && (
          <Animated.View key="confirm" entering={FadeInDown.duration(350)}>
            <View style={styles.hero}>
              <View style={styles.warnRing}>
                <Ionicons name="warning" size={34} color={colors.danger} />
              </View>
              <Txt variant="title" align="center" style={styles.heroTitle}>
                Confirm deletion
              </Txt>
              <Txt variant="body" tone="secondary" align="center">
                This permanently deletes your account
                {partner ? ` ${partner.partnerCode}` : ''}. It cannot be undone.
              </Txt>
            </View>

            {error && <Notice tone="error" message={error} />}

            <Glass rounded={radius.lg} style={styles.card}>
              <Txt variant="smallMedium">
                Type{' '}
                <Txt variant="smallMedium" tone="danger">
                  DELETE
                </Txt>{' '}
                to confirm
              </Txt>
              <TextInput
                value={typed}
                onChangeText={setTyped}
                placeholder="DELETE"
                placeholderTextColor="rgba(235,184,176,0.45)"
                autoCapitalize="characters"
                autoCorrect={false}
                autoComplete="off"
                maxLength={10}
                style={[styles.typeInput, confirmed && styles.typeInputOk]}
                accessibilityLabel="Type DELETE to confirm"
              />
              {confirmed && (
                <Animated.View entering={FadeIn.duration(200)} style={styles.okRow}>
                  <Ionicons name="checkmark-circle" size={16} color={colors.success} />
                  <Txt variant="caption" tone="success">
                    Confirmed. Tap “Delete my account” below.
                  </Txt>
                </Animated.View>
              )}
            </Glass>
          </Animated.View>
        )}
      </Screen>

      {/* Mounted only while open, so every opening starts with an empty hold. */}
      {popup && (
        <ConfirmPopup
          visible
          balanceText={balance > 0 ? fmt.amount(balance) : null}
          onCancel={() => setPopup(false)}
          onConfirm={() => void deleteNow()}
        />
      )}
    </>
  );
}

function StepDots({ index }: { index: number }) {
  return (
    <View style={styles.dots} accessibilityLabel={`Step ${index + 1} of 3`}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={[styles.dot, i === index && styles.dotOn, i < index && styles.dotDone]} />
      ))}
    </View>
  );
}

/** A gently swaying broken heart. */
function SadMark() {
  const tilt = useSharedValue(0);
  useEffect(() => {
    tilt.value = withRepeat(withSequence(withTiming(-6, { duration: 900 }), withTiming(6, { duration: 900 })), -1, true);
    return () => cancelAnimation(tilt);
  }, [tilt]);
  const style = useAnimatedStyle(() => ({
    transform: [{ rotate: `${tilt.value}deg` }],
  }));
  return (
    <Animated.View entering={ZoomIn.springify().damping(12)} style={styles.sadRing}>
      <Animated.View style={style}>
        <Ionicons name="heart-dislike" size={40} color={colors.gold} />
      </Animated.View>
    </Animated.View>
  );
}

function LossRow({
  icon,
  title,
  detail,
  highlight,
  delay,
  last,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  detail: string;
  highlight?: boolean;
  delay: number;
  last?: boolean;
}) {
  return (
    <Animated.View entering={FadeInDown.delay(delay).duration(350)} style={[styles.lossRow, !last && styles.lossDivider]}>
      <View style={[styles.lossIcon, highlight && styles.lossIconHot]}>
        <Ionicons name={icon} size={20} color={highlight ? colors.danger : colors.gold} />
      </View>
      <View style={styles.lossBody}>
        <Txt variant="bodyMedium" tone={highlight ? 'danger' : 'default'}>
          {title}
        </Txt>
        <Txt variant="caption" tone="secondary">
          {detail}
        </Txt>
      </View>
    </Animated.View>
  );
}

/**
 * The last check: a popup over the page. "Delete forever" fills while held, so a stray tap can't
 * delete the account. Screen readers get a plain double-tap action instead of the hold.
 */
function ConfirmPopup({
  visible,
  balanceText,
  onCancel,
  onConfirm,
}: {
  visible: boolean;
  balanceText: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const progress = useSharedValue(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [holding, setHolding] = useState(false);

  const stopHold = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);
    cancelAnimation(progress);
    progress.value = withTiming(0, { duration: 200 });
  };

  // Closing mid-hold must not delete.
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  const startHold = () => {
    setHolding(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    progress.value = withTiming(1, {
      duration: HOLD_MS,
      easing: Easing.linear,
    });
    timer.current = setTimeout(() => {
      timer.current = null;
      setHolding(false);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      onConfirm();
    }, HOLD_MS);
  };

  const fill = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel} supportedOrientations={['portrait', 'landscape']}>
      <View style={styles.backdrop}>
        <Animated.View entering={FadeInUp.springify().damping(16)} style={styles.popup}>
          <View style={styles.popupIcon}>
            <Ionicons name="trash" size={30} color={colors.white} />
          </View>
          <Txt variant="heading" align="center" style={styles.popupTitle}>
            Delete your account forever?
          </Txt>
          <Txt variant="small" tone="secondary" align="center">
            Your account, QR codes and personal details will be erased right away.
            {balanceText ? ` Your ${balanceText} wallet balance will be lost.` : ''} This can’t be undone.
          </Txt>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Delete forever"
            accessibilityHint={Platform.OS === 'web' ? undefined : 'Press and hold to delete your account'}
            accessibilityActions={[{ name: 'activate' }]}
            onAccessibilityAction={(e) => e.nativeEvent.actionName === 'activate' && onConfirm()}
            onPressIn={startHold}
            onPressOut={() => timer.current && stopHold()}
            style={styles.holdButton}
          >
            <Animated.View style={[styles.holdFill, fill]} />
            <View style={styles.holdLabel}>
              <Ionicons name="finger-print" size={18} color={colors.white} />
              <Txt variant="bodyMedium" style={styles.holdText}>
                {holding ? 'Keep holding…' : 'Hold to delete forever'}
              </Txt>
            </View>
          </Pressable>

          <Button label="Cancel, keep my account" variant="secondary" onPress={onCancel} style={styles.popupCancel} />
        </Animated.View>
      </View>
    </Modal>
  );
}

function DeletingView() {
  const spin = useSharedValue(0);
  useEffect(() => {
    spin.value = withRepeat(withTiming(360, { duration: 1100, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(spin);
  }, [spin]);
  const style = useAnimatedStyle(() => ({
    transform: [{ rotate: `${spin.value}deg` }],
  }));
  return (
    <Screen scroll={false}>
      <View style={styles.center}>
        <Animated.View style={[styles.spinner, style]} />
        <Txt variant="heading" align="center" style={styles.centerTitle}>
          Deleting your account…
        </Txt>
        <Txt variant="small" tone="secondary" align="center">
          Erasing your details. Please keep the app open.
        </Txt>
      </View>
    </Screen>
  );
}

function GoodbyeView({ name, partnerCode, onDone }: { name: string; partnerCode: string | null; onDone: () => void }) {
  return (
    <Screen scroll={false} footer={<Button label="Done" onPress={onDone} />}>
      <View style={styles.center}>
        <Animated.View entering={ZoomIn.springify().damping(10)} style={styles.doneRing}>
          <Ionicons name="checkmark" size={46} color={colors.textOnGold} />
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(200).duration(400)}>
          <Txt variant="title" align="center" style={styles.centerTitle}>
            Your account has been deleted
          </Txt>
          <Txt variant="body" tone="secondary" align="center">
            Thank you for being part of Lot More Wins, {name}.{'\n'}Your personal details have been erased.
          </Txt>
          {partnerCode && (
            <Txt variant="caption" tone="muted" align="center" style={styles.doneCode}>
              Deleted account: {partnerCode}
            </Txt>
          )}
        </Animated.View>
        <Animated.View entering={FadeIn.delay(500).duration(500)}>
          <Txt variant="small" tone="gold" align="center" style={styles.doneWave}>
            You’re always welcome back 💛
          </Txt>
        </Animated.View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  footerStack: { gap: space.sm },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: space.xs,
    marginTop: space.xs,
    marginBottom: space.lg,
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.line },
  dotOn: { width: 24, backgroundColor: colors.gold },
  dotDone: { backgroundColor: colors.goldMuted },
  hero: {
    alignItems: 'center',
    marginBottom: space.lg,
    paddingHorizontal: space.xs,
  },
  heroTitle: { marginTop: space.md, marginBottom: space.xs },
  sadRing: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: colors.goldSoft,
    borderWidth: 1,
    borderColor: colors.goldLine,
    alignItems: 'center',
    justifyContent: 'center',
  },
  warnRing: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: 'rgba(232,138,128,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: { padding: space.md, marginBottom: space.md },
  lossRow: { flexDirection: 'row', gap: space.sm, paddingVertical: space.sm },
  lossDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  lossIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.goldSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lossIconHot: { backgroundColor: colors.dangerSoft },
  lossBody: { flex: 1, gap: 2 },
  note: {
    marginTop: space.xs,
    marginBottom: space.lg,
    paddingHorizontal: space.sm,
  },
  sectionTitle: { marginBottom: space.xxs },
  sectionCopy: { marginBottom: space.md },
  chips: { gap: space.xs },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glass,
  },
  chipOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  chipText: { flex: 1 },
  tip: {
    flexDirection: 'row',
    gap: space.sm,
    padding: space.md,
    marginTop: space.md,
  },
  tipBody: { flex: 1, gap: 2 },
  tipLink: { marginTop: space.xxs },
  commentLabel: { marginTop: space.lg, marginBottom: space.xs },
  comment: {
    minHeight: 96,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glass,
    color: colors.text,
    fontFamily: fonts.regular,
    fontSize: 15,
    padding: space.md,
    marginBottom: space.xxs,
  },
  typeInput: {
    marginTop: space.sm,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: 'rgba(232,138,128,0.45)',
    backgroundColor: colors.canvasDeep,
    color: colors.text,
    fontFamily: fonts.semibold,
    fontSize: 20,
    letterSpacing: 6,
    textAlign: 'center',
    paddingVertical: space.sm,
  },
  typeInputOk: { borderColor: colors.success },
  okRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xxs,
    marginTop: space.sm,
  },
  backdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'center',
    alignItems: 'center',
    padding: space.xl,
  },
  popup: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.line,
    padding: space.xl,
    paddingTop: space.xxxl + space.md,
    alignItems: 'stretch',
  },
  popupIcon: {
    position: 'absolute',
    top: -36,
    alignSelf: 'center',
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.brandRed,
    borderWidth: 4,
    borderColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  popupTitle: { marginBottom: space.xs },
  holdButton: {
    marginTop: space.xl,
    height: 54,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(209,36,38,0.35)',
    borderWidth: 1,
    borderColor: colors.brandRed,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  holdFill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: colors.brandRed,
  },
  holdLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
  },
  holdText: { color: colors.white },
  popupCancel: { marginTop: space.sm },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.md,
  },
  centerTitle: { marginTop: space.xl, marginBottom: space.xs },
  spinner: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 4,
    borderColor: colors.line,
    borderTopColor: colors.gold,
  },
  doneRing: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneCode: { marginTop: space.md },
  doneWave: { marginTop: space.xl },
});
