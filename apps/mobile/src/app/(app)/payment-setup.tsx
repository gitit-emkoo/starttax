import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  getPaymentSetup,
  type CorporationCardType,
  upsertPaymentSetup,
} from '@/api/endpoints/payment-setup';
import { ErrorBanner } from '@/components/ErrorBanner';
import { PrimaryButton } from '@/components/PrimaryButton';
import { SurfaceCard } from '@/components/SurfaceCard';
import { CORPORATE_ACCOUNTS_SCREEN_TITLE } from '@/constants/corporateAccountsCopy';
import { deriveIssuerKeyFromIssuerName } from '@/lib/paymentCardIssuer';
import { queryKeys } from '@/hooks/queries/keys';
import { useSessionStore } from '@/stores/session.store';
import { colors, spacing } from '@/theme/design';

type BankForm = {
  id?: string;
  bankName: string;
  accountLast4: string;
  displayName: string;
  isActive: boolean;
};

type CardForm = {
  id?: string;
  cardType: CorporationCardType;
  issuerName: string;
  cardNumberLast4: string;
  linkedBankAccountId: string;
  isActive: boolean;
};

type SaveMode = 'banks' | 'cards';

function toBankForm(item: {
  id: string;
  bankName: string;
  accountLast4: string;
  displayName: string | null;
  isActive: boolean;
}): BankForm {
  return {
    id: item.id,
    bankName: item.bankName,
    accountLast4: item.accountLast4,
    displayName: item.displayName ?? '',
    isActive: item.isActive,
  };
}

function toCardForm(item: {
  id: string;
  cardType: CorporationCardType;
  issuerName: string;
  issuerKey: string;
  cardNumberLast4: string;
  linkedBankAccountId: string | null;
  isActive: boolean;
}): CardForm {
  return {
    id: item.id,
    cardType: item.cardType,
    issuerName: item.issuerName,
    cardNumberLast4: item.cardNumberLast4,
    linkedBankAccountId: item.linkedBankAccountId ?? '',
    isActive: item.isActive,
  };
}

function bankSummaryStatus(bank: BankForm): string {
  const name = bank.displayName.trim() || bank.bankName.trim();
  const last4 = bank.accountLast4.trim();
  const parts: string[] = [];
  if (name) parts.push(name);
  if (last4.length === 4) parts.push(`···${last4}`);
  if (!bank.id) {
    parts.push('저장 전');
  } else if (!bank.bankName.trim() || last4.length !== 4) {
    parts.push('입력 미완료');
  }
  return parts.length > 0 ? parts.join(' · ') : '입력 대기';
}

function cloneBankForms(items: BankForm[]): BankForm[] {
  return items.map((b) => ({ ...b }));
}

function cloneCardForms(items: CardForm[]): CardForm[] {
  return items.map((c) => ({ ...c }));
}

function normalizeBank(bank: BankForm) {
  return {
    bankName: bank.bankName.trim(),
    accountLast4: bank.accountLast4.trim(),
    displayName: bank.displayName.trim(),
    isActive: bank.isActive,
  };
}

function normalizeCard(card: CardForm) {
  return {
    cardType: card.cardType,
    issuerName: card.issuerName.trim(),
    cardNumberLast4: card.cardNumberLast4.trim(),
    linkedBankAccountId: card.linkedBankAccountId,
    isActive: card.isActive,
  };
}

function isBankItemDirty(bank: BankForm, baseline?: BankForm): boolean {
  if (!bank.id) return true;
  if (!baseline) return true;
  const current = normalizeBank(bank);
  const saved = normalizeBank(baseline);
  return (
    current.bankName !== saved.bankName ||
    current.accountLast4 !== saved.accountLast4 ||
    current.displayName !== saved.displayName ||
    current.isActive !== saved.isActive
  );
}

function isCardItemDirty(card: CardForm, baseline?: CardForm): boolean {
  if (!card.id) return true;
  if (!baseline) return true;
  const current = normalizeCard(card);
  const saved = normalizeCard(baseline);
  return (
    current.cardType !== saved.cardType ||
    current.issuerName !== saved.issuerName ||
    current.cardNumberLast4 !== saved.cardNumberLast4 ||
    current.linkedBankAccountId !== saved.linkedBankAccountId ||
    current.isActive !== saved.isActive
  );
}

function isBanksSectionDirty(banks: BankForm[], baseline: BankForm[]): boolean {
  if (banks.length !== baseline.length) return true;
  return banks.some((bank) => {
    const base = bank.id ? baseline.find((b) => b.id === bank.id) : undefined;
    return isBankItemDirty(bank, base);
  });
}

function isCardsSectionDirty(cards: CardForm[], baseline: CardForm[]): boolean {
  if (cards.length !== baseline.length) return true;
  return cards.some((card) => {
    const base = card.id ? baseline.find((c) => c.id === card.id) : undefined;
    return isCardItemDirty(card, base);
  });
}

function cardSummaryStatus(
  card: CardForm,
  bankOptions: Array<{ id: string; label: string }>,
): string {
  const issuer = card.issuerName.trim();
  const last4 = card.cardNumberLast4.trim();
  const typeLabel = card.cardType === 'CREDIT' ? '신용' : '체크';
  const linked = bankOptions.find((b) => b.id === card.linkedBankAccountId)?.label;
  const parts: string[] = [];
  if (issuer) parts.push(issuer);
  if (last4.length === 4) parts.push(`···${last4}`);
  parts.push(typeLabel);
  if (linked) parts.push(`→ ${linked}`);
  if (!card.id) {
    parts.push('저장 전');
  } else if (!issuer || last4.length !== 4 || !card.linkedBankAccountId) {
    parts.push('입력 미완료');
  }
  return parts.length > 0 ? parts.join(' · ') : '입력 대기';
}

export default function PaymentSetupScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const corporationId = useSessionStore((s) => s.corporationId);
  const [banks, setBanks] = useState<BankForm[]>([]);
  const [cards, setCards] = useState<CardForm[]>([]);
  const [baselineBanks, setBaselineBanks] = useState<BankForm[]>([]);
  const [baselineCards, setBaselineCards] = useState<CardForm[]>([]);
  const [openBankKeys, setOpenBankKeys] = useState<Record<string, boolean>>({});
  const [openCardKeys, setOpenCardKeys] = useState<Record<string, boolean>>({});
  const [hydratedCorpId, setHydratedCorpId] = useState<string | null>(null);

  const applyFormsFromServer = useCallback(
    (
      bankAccounts: Array<{
        id: string;
        bankName: string;
        accountLast4: string;
        displayName: string | null;
        isActive: boolean;
      }>,
      serverCards: Array<{
        id: string;
        cardType: string;
        issuerName: string;
        issuerKey: string;
        cardNumberLast4: string;
        linkedBankAccountId: string | null;
        isActive: boolean;
      }>,
    ) => {
      const nextBanks = bankAccounts.map(toBankForm);
      const nextCards = serverCards.map((c) =>
        toCardForm({
          ...c,
          cardType: c.cardType as CorporationCardType,
        }),
      );
      setBanks(nextBanks);
      setCards(nextCards);
      setBaselineBanks(cloneBankForms(nextBanks));
      setBaselineCards(cloneCardForms(nextCards));
      setOpenBankKeys({});
      setOpenCardKeys({});
    },
    [],
  );

  const setupQuery = useQuery({
    queryKey: queryKeys.paymentSetup(corporationId),
    queryFn: getPaymentSetup,
    enabled: !!corporationId,
    retry: 1,
  });

  const saveMutation = useMutation({
    mutationFn: async (mode: SaveMode) => {
      if (!corporationId) {
        throw new Error('회사가 선택되지 않았습니다. 회사 정보에서 회사를 먼저 만들어 주세요.');
      }
      if (setupQuery.isLoading || setupQuery.isFetching) {
        throw new Error('등록 정보를 불러오는 중입니다. 잠시 후 다시 시도해 주세요.');
      }

      const normalizedBanks = banks.map((b, index) => ({
        index,
        id: b.id,
        bankName: b.bankName.trim(),
        accountLast4: b.accountLast4.trim(),
        displayName: b.displayName.trim(),
        isActive: b.isActive,
      }));
      const normalizedCards = cards.map((c, index) => ({
        index,
        id: c.id,
        cardType: c.cardType,
        issuerName: c.issuerName.trim(),
        issuerKey: deriveIssuerKeyFromIssuerName(c.issuerName),
        cardNumberLast4: c.cardNumberLast4.trim(),
        linkedBankAccountId: c.linkedBankAccountId,
        isActive: c.isActive,
      }));

      if (mode === 'banks') {
        if (normalizedBanks.length === 0) {
          throw new Error(
            '저장할 통장이 없습니다. 「통장 추가」 후 더보기에서 은행명·계좌 끝 4자리를 입력해 주세요.',
          );
        }
        const invalidBank = normalizedBanks.find(
          (b) => !b.bankName || b.accountLast4.length !== 4,
        );
        if (invalidBank) {
          throw new Error(
            `통장 ${invalidBank.index + 1}번 입력을 확인해주세요 (은행명/계좌 4자리 필수).`,
          );
        }
      }

      const hasUnsavedBank = normalizedBanks.some((b) => !b.id);
      if (mode === 'cards' && hasUnsavedBank) {
        throw new Error('카드 저장 전에 통장을 먼저 저장해주세요.');
      }

      if (mode === 'cards') {
        const invalidCard = normalizedCards.find(
          (c) =>
            !c.issuerName ||
            !c.issuerKey ||
            c.cardNumberLast4.length !== 4 ||
            !c.linkedBankAccountId,
        );
        if (invalidCard) {
          throw new Error(
            `카드 ${invalidCard.index + 1}번 입력을 확인해주세요 (카드사/끝4자리/연결통장 필수).`,
          );
        }
      }

      const payload = {
        bankAccounts: normalizedBanks.map((b) => ({
          id: b.id,
          bankName: b.bankName,
          accountLast4: b.accountLast4,
          displayName: b.displayName || undefined,
          isActive: b.isActive,
        })),
        cards: normalizedCards.map((c) => ({
          id: c.id,
          cardType: c.cardType,
          issuerName: c.issuerName,
          issuerKey: c.issuerKey,
          cardNumberLast4: c.cardNumberLast4,
          linkedBankAccountId: c.linkedBankAccountId || undefined,
          isActive: c.isActive,
        })),
      };

      return upsertPaymentSetup(payload);
    },
    onSuccess: (data) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.paymentSetup(corporationId),
      });
      applyFormsFromServer(data.bankAccounts, data.cards);
      setHydratedCorpId(corporationId);
      Alert.alert('저장 완료', '법인 통장·카드 정보가 저장되었습니다.', [
        { text: '계속 등록', style: 'cancel' },
        {
          text: '홈으로',
          onPress: () => router.replace('/home' as '/closing'),
        },
      ]);
    },
    onError: (err) => {
      const message =
        err instanceof Error
          ? err.message
          : '저장 중 오류가 발생했습니다.';
      Alert.alert('저장 실패', message);
    },
  });

  useFocusEffect(
    useCallback(() => {
      saveMutation.reset();
    }, [saveMutation]),
  );

  const bankOptions = useMemo(
    () =>
      banks.map((b) => ({
        id: b.id ?? '',
        label: `${b.displayName.trim() || b.bankName} ···${b.accountLast4 || '____'}`,
      })),
    [banks],
  );

  useEffect(() => {
    if (!corporationId) {
      setBanks([]);
      setCards([]);
      setBaselineBanks([]);
      setBaselineCards([]);
      setOpenBankKeys({});
      setOpenCardKeys({});
      setHydratedCorpId(null);
      return;
    }
    if (!setupQuery.data || hydratedCorpId === corporationId) return;
    applyFormsFromServer(
      setupQuery.data.bankAccounts ?? [],
      setupQuery.data.cards ?? [],
    );
    setHydratedCorpId(corporationId);
  }, [corporationId, setupQuery.data, hydratedCorpId, applyFormsFromServer]);

  const isAnyBankOpen = useMemo(
    () => Object.values(openBankKeys).some(Boolean),
    [openBankKeys],
  );
  const isAnyCardOpen = useMemo(
    () => Object.values(openCardKeys).some(Boolean),
    [openCardKeys],
  );
  const banksShowSave =
    isAnyBankOpen || isBanksSectionDirty(banks, baselineBanks);
  const cardsShowSave =
    isAnyCardOpen || isCardsSectionDirty(cards, baselineCards);

  function bankKey(bank: BankForm, idx: number): string {
    return bank.id ?? `new-bank-${idx}`;
  }

  function cardKey(card: CardForm, idx: number): string {
    return card.id ?? `new-card-${idx}`;
  }

  function findBankBaseline(bank: BankForm): BankForm | undefined {
    if (!bank.id) return undefined;
    return baselineBanks.find((b) => b.id === bank.id);
  }

  function findCardBaseline(card: CardForm): CardForm | undefined {
    if (!card.id) return undefined;
    return baselineCards.find((c) => c.id === card.id);
  }

  function toggleBankOpen(key: string, idx: number) {
    const isOpen = !!openBankKeys[key];
    if (!isOpen) {
      setOpenBankKeys((prev) => ({ ...prev, [key]: true }));
      return;
    }

    const bank = banks[idx];
    const baseline = findBankBaseline(bank);
    if (!isBankItemDirty(bank, baseline)) {
      setOpenBankKeys((prev) => ({ ...prev, [key]: false }));
      return;
    }

    Alert.alert(
      '저장하지 않은 변경',
      '수정한 내용이 있습니다. 저장하지 않고 접을까요?',
      [
        { text: '계속 수정', style: 'cancel' },
        {
          text: '접기',
          onPress: () => {
            if (!bank.id) {
              setBanks((prev) => prev.filter((_, i) => i !== idx));
              setOpenBankKeys({});
              return;
            }
            if (baseline) {
              setBanks((prev) =>
                prev.map((b, i) => (i === idx ? { ...baseline } : b)),
              );
            }
            setOpenBankKeys((prev) => ({ ...prev, [key]: false }));
          },
        },
      ],
    );
  }

  function toggleCardOpen(key: string, idx: number) {
    const isOpen = !!openCardKeys[key];
    if (!isOpen) {
      setOpenCardKeys((prev) => ({ ...prev, [key]: true }));
      return;
    }

    const card = cards[idx];
    const baseline = findCardBaseline(card);
    if (!isCardItemDirty(card, baseline)) {
      setOpenCardKeys((prev) => ({ ...prev, [key]: false }));
      return;
    }

    Alert.alert(
      '저장하지 않은 변경',
      '수정한 내용이 있습니다. 저장하지 않고 접을까요?',
      [
        { text: '계속 수정', style: 'cancel' },
        {
          text: '접기',
          onPress: () => {
            if (!card.id) {
              setCards((prev) => prev.filter((_, i) => i !== idx));
              setOpenCardKeys({});
              return;
            }
            if (baseline) {
              setCards((prev) =>
                prev.map((c, i) => (i === idx ? { ...baseline } : c)),
              );
            }
            setOpenCardKeys((prev) => ({ ...prev, [key]: false }));
          },
        },
      ],
    );
  }

  function handleAddBank() {
    setBanks((prev) => {
      const next = [
        ...prev,
        { bankName: '', accountLast4: '', displayName: '', isActive: true },
      ];
      const idx = next.length - 1;
      const key = `new-bank-${idx}`;
      setOpenBankKeys({ [key]: true });
      return next;
    });
  }

  function handleAddCard() {
    setCards((prev) => {
      const next = [
        ...prev,
        {
          cardType: 'CREDIT' as const,
          issuerName: '',
          cardNumberLast4: '',
          linkedBankAccountId: '',
          isActive: true,
        },
      ];
      const idx = next.length - 1;
      const key = `new-card-${idx}`;
      setOpenCardKeys({ [key]: true });
      return next;
    });
  }

  return (
    <>
      <Stack.Screen options={{ title: CORPORATE_ACCOUNTS_SCREEN_TITLE }} />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.container}
      >
      {setupQuery.isLoading ? (
        <Text style={styles.hint}>등록 정보 불러오는 중…</Text>
      ) : null}

      {!corporationId ? (
        <Text style={styles.warn}>
          회사가 선택되지 않았습니다. 홈 → 회사 정보에서 회사를 만들거나 선택해 주세요.
        </Text>
      ) : null}

      <SurfaceCard style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>법인통장</Text>
        <ErrorBanner error={setupQuery.error} />
        <ErrorBanner
          error={
            saveMutation.error && saveMutation.variables === 'banks'
              ? saveMutation.error
              : null
          }
        />
        {banks.map((bank, idx) => (
          <View key={bankKey(bank, idx)} style={styles.card}>
            <Pressable
              style={styles.summaryRow}
              onPress={() => toggleBankOpen(bankKey(bank, idx), idx)}
            >
              <View style={styles.summaryText}>
                <Text style={styles.summaryTitle}>
                  {bank.bankName.trim() || bank.displayName.trim() || `통장 ${idx + 1}`}
                </Text>
                <Text style={styles.summaryStatus}>{bankSummaryStatus(bank)}</Text>
              </View>
              <Text style={styles.summaryHint}>
                {openBankKeys[bankKey(bank, idx)] ? '접기' : '더보기'}
              </Text>
            </Pressable>
            {openBankKeys[bankKey(bank, idx)] ? (
              <>
                <TextInput
                  style={styles.input}
                  value={bank.bankName}
                  placeholder="은행명 (예: 국민은행)"
                  onChangeText={(text) =>
                    setBanks((prev) =>
                      prev.map((b, i) => (i === idx ? { ...b, bankName: text } : b)),
                    )
                  }
                />
                <TextInput
                  style={styles.input}
                  value={bank.accountLast4}
                  placeholder="계좌 끝 4자리"
                  keyboardType="number-pad"
                  maxLength={4}
                  onChangeText={(text) =>
                    setBanks((prev) =>
                      prev.map((b, i) =>
                        i === idx ? { ...b, accountLast4: text.replace(/[^0-9]/g, '') } : b,
                      ),
                    )
                  }
                />
                <TextInput
                  style={styles.input}
                  value={bank.displayName}
                  placeholder="표시 이름 (선택)"
                  onChangeText={(text) =>
                    setBanks((prev) =>
                      prev.map((b, i) => (i === idx ? { ...b, displayName: text } : b)),
                    )
                  }
                />
              </>
            ) : null}
          </View>
        ))}
        {banksShowSave ? (
          <PrimaryButton
            title="통장 저장"
            loading={saveMutation.isPending && saveMutation.variables === 'banks'}
            disabled={
              (saveMutation.isPending && saveMutation.variables === 'banks') ||
              (saveMutation.isPending && saveMutation.variables === 'cards') ||
              (setupQuery.isLoading && !setupQuery.data) ||
              !corporationId
            }
            onPress={() => {
              if (saveMutation.isPending) return;
              saveMutation.mutate('banks');
            }}
          />
        ) : (
          <PrimaryButton
            title="통장 추가"
            disabled={!corporationId}
            onPress={handleAddBank}
          />
        )}
      </SurfaceCard>

      <SurfaceCard style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>법인카드</Text>
        <ErrorBanner
          error={
            saveMutation.error && saveMutation.variables === 'cards'
              ? saveMutation.error
              : null
          }
        />
        {cards.map((card, idx) => (
          <View key={cardKey(card, idx)} style={styles.card}>
            <Pressable
              style={styles.summaryRow}
              onPress={() => toggleCardOpen(cardKey(card, idx), idx)}
            >
              <View style={styles.summaryText}>
                <Text style={styles.summaryTitle}>
                  {card.issuerName.trim() || `카드 ${idx + 1}`}
                </Text>
                <Text style={styles.summaryStatus}>
                  {cardSummaryStatus(card, bankOptions)}
                </Text>
              </View>
              <Text style={styles.summaryHint}>
                {openCardKeys[cardKey(card, idx)] ? '접기' : '더보기'}
              </Text>
            </Pressable>
            {openCardKeys[cardKey(card, idx)] ? (
              <>
                <View style={styles.row}>
                  <Pressable
                    style={[styles.pill, card.cardType === 'CREDIT' && styles.pillActive]}
                    onPress={() =>
                      setCards((prev) =>
                        prev.map((c, i) => (i === idx ? { ...c, cardType: 'CREDIT' } : c)),
                      )
                    }
                  >
                    <Text>신용</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.pill, card.cardType === 'CHECK' && styles.pillActive]}
                    onPress={() =>
                      setCards((prev) =>
                        prev.map((c, i) => (i === idx ? { ...c, cardType: 'CHECK' } : c)),
                      )
                    }
                  >
                    <Text>체크</Text>
                  </Pressable>
                </View>
                <TextInput
                  style={styles.input}
                  value={card.issuerName}
                  placeholder="카드사명 (예: 우리카드, 현대카드)"
                  onChangeText={(text) =>
                    setCards((prev) =>
                      prev.map((c, i) => (i === idx ? { ...c, issuerName: text } : c)),
                    )
                  }
                />
                <Text style={styles.fieldHint}>
                  통장 카드대금 적요 매칭은 카드사명으로 자동 처리됩니다.
                </Text>
                <TextInput
                  style={styles.input}
                  value={card.cardNumberLast4}
                  placeholder="카드 끝 4자리"
                  keyboardType="number-pad"
                  maxLength={4}
                  onChangeText={(text) =>
                    setCards((prev) =>
                      prev.map((c, i) =>
                        i === idx ? { ...c, cardNumberLast4: text.replace(/[^0-9]/g, '') } : c,
                      ),
                    )
                  }
                />

                <Text style={styles.fieldLabel}>연결 통장</Text>
                {bankOptions.length === 0 ? (
                  <Text style={styles.warn}>먼저 통장을 등록해주세요.</Text>
                ) : (
                  bankOptions.map((opt) => (
                    <Pressable
                      key={`${idx}-${opt.id}`}
                      style={[
                        styles.option,
                        card.linkedBankAccountId === opt.id && styles.optionActive,
                      ]}
                      onPress={() =>
                        setCards((prev) =>
                          prev.map((c, i) =>
                            i === idx ? { ...c, linkedBankAccountId: opt.id } : c,
                          ),
                        )
                      }
                    >
                      <Text>{opt.label}</Text>
                    </Pressable>
                  ))
                )}

              </>
            ) : null}
          </View>
        ))}
        {cardsShowSave ? (
          <PrimaryButton
            title="카드 저장"
            loading={saveMutation.isPending && saveMutation.variables === 'cards'}
            disabled={
              (saveMutation.isPending && saveMutation.variables === 'cards') ||
              (saveMutation.isPending && saveMutation.variables === 'banks') ||
              !corporationId
            }
            onPress={() => {
              if (saveMutation.isPending) return;
              saveMutation.mutate('cards');
            }}
          />
        ) : (
          <PrimaryButton
            title="카드 추가"
            disabled={!corporationId}
            onPress={handleAddCard}
          />
        )}
      </SurfaceCard>

      <Pressable
        style={styles.homeLink}
        onPress={() => router.replace('/home' as '/closing')}
      >
        <Text style={styles.homeLinkText}>홈으로</Text>
      </Pressable>
    </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.background },
  container: {
    padding: spacing.screen,
    paddingBottom: 32,
    gap: spacing.gap,
  },
  hint: { color: colors.textMuted, marginBottom: 4 },
  sectionCard: { gap: spacing.gap },
  sectionTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  card: {
    borderWidth: 1,
    borderColor: colors.handle,
    borderRadius: 12,
    padding: 12,
    gap: 8,
    backgroundColor: colors.surface,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.handle,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: colors.surface,
    color: colors.text,
  },
  row: { flexDirection: 'row', gap: 8 },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  summaryText: { flex: 1, gap: 2 },
  summaryTitle: { fontSize: 15, fontWeight: '600' },
  summaryStatus: { fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  summaryHint: { fontSize: 12, color: colors.textMuted },
  pill: {
    borderWidth: 1,
    borderColor: colors.handle,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  pillActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  fieldLabel: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  fieldHint: { fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  option: {
    padding: 8,
    borderWidth: 1,
    borderColor: colors.handle,
    borderRadius: 8,
  },
  optionActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  warn: { color: colors.warnText },
  homeLink: {
    alignSelf: 'center',
    paddingVertical: 8,
  },
  homeLinkText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.primary,
  },
});

