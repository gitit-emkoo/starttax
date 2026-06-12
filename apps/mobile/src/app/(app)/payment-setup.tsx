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
import {
  CORPORATE_ACCOUNTS_HOME_PROMPT,
  CORPORATE_ACCOUNTS_SCREEN_TITLE,
} from '@/constants/corporateAccountsCopy';
import { deriveIssuerKeyFromIssuerName } from '@/lib/paymentCardIssuer';
import { queryKeys } from '@/hooks/queries/keys';
import { useSessionStore } from '@/stores/session.store';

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

export default function PaymentSetupScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const corporationId = useSessionStore((s) => s.corporationId);
  const [banks, setBanks] = useState<BankForm[]>([]);
  const [cards, setCards] = useState<CardForm[]>([]);
  const [openBankKeys, setOpenBankKeys] = useState<Record<string, boolean>>({});
  const [openCardKeys, setOpenCardKeys] = useState<Record<string, boolean>>({});
  const [hydratedCorpId, setHydratedCorpId] = useState<string | null>(null);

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
      setBanks(data.bankAccounts.map(toBankForm));
      setCards(
        data.cards.map((c) =>
          toCardForm({
            ...c,
            cardType: c.cardType as CorporationCardType,
          }),
        ),
      );
      setOpenBankKeys({});
      setOpenCardKeys({});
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
      setHydratedCorpId(null);
      return;
    }
    if (!setupQuery.data || hydratedCorpId === corporationId) return;
    setBanks(setupQuery.data.bankAccounts?.map(toBankForm) ?? []);
    setCards(
      (setupQuery.data.cards ?? []).map((c) =>
        toCardForm({
          ...c,
          cardType: c.cardType as CorporationCardType,
        }),
      ),
    );
    setHydratedCorpId(corporationId);
  }, [corporationId, setupQuery.data, hydratedCorpId]);

  function bankKey(bank: BankForm, idx: number): string {
    return bank.id ?? `new-bank-${idx}`;
  }

  function cardKey(card: CardForm, idx: number): string {
    return card.id ?? `new-card-${idx}`;
  }

  return (
    <>
      <Stack.Screen options={{ title: CORPORATE_ACCOUNTS_SCREEN_TITLE }} />
      <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>{CORPORATE_ACCOUNTS_SCREEN_TITLE}</Text>
      <Text style={styles.hint}>
        {CORPORATE_ACCOUNTS_HOME_PROMPT} 카드에는 대금이 빠져나가는 법인 통장을
        연결해 주세요.
      </Text>

      <ErrorBanner error={setupQuery.error} />
      <ErrorBanner error={saveMutation.error} />

      {setupQuery.isLoading ? (
        <Text style={styles.hint}>등록 정보 불러오는 중…</Text>
      ) : null}

      {!corporationId ? (
        <Text style={styles.warn}>
          회사가 선택되지 않았습니다. 홈 → 회사 정보에서 회사를 만들거나 선택해 주세요.
        </Text>
      ) : null}

      {setupQuery.isSuccess && banks.length === 0 && cards.length === 0 ? (
        <Text style={styles.hint}>
          등록된 통장·카드가 없습니다. 아래에서 통장을 추가한 뒤 저장해 주세요.
        </Text>
      ) : null}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>등록한 통장</Text>
        {banks.map((bank, idx) => (
          <View key={bankKey(bank, idx)} style={styles.card}>
            <Pressable
              style={styles.summaryRow}
              onPress={() =>
                setOpenBankKeys((prev) => ({
                  ...prev,
                  [bankKey(bank, idx)]: !prev[bankKey(bank, idx)],
                }))
              }
            >
              <Text style={styles.summaryTitle}>
                {bank.bankName.trim() || `통장 ${idx + 1}`}
              </Text>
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
        <PrimaryButton
          title="통장 추가"
          variant="secondary"
          onPress={() =>
            setBanks((prev) => {
              const next = [
                ...prev,
                { bankName: '', accountLast4: '', displayName: '', isActive: true },
              ];
              const idx = next.length - 1;
              const key = `new-bank-${idx}`;
              setOpenBankKeys((prevOpen) => ({ ...prevOpen, [key]: true }));
              return next;
            })
          }
        />
        <PrimaryButton
          title="통장 저장"
          loading={saveMutation.isPending && saveMutation.variables === 'banks'}
          disabled={
            (saveMutation.isPending && saveMutation.variables === 'banks') ||
            (setupQuery.isLoading && !setupQuery.data) ||
            !corporationId
          }
          onPress={() => {
            if (saveMutation.isPending) return;
            saveMutation.mutate('banks');
          }}
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>등록한 카드</Text>
        {cards.length === 0 ? (
          <Text style={styles.hint}>등록된 카드가 없습니다. 카드 추가를 눌러주세요.</Text>
        ) : null}
        {cards.map((card, idx) => (
          <View key={cardKey(card, idx)} style={styles.card}>
            <Pressable
              style={styles.summaryRow}
              onPress={() =>
                setOpenCardKeys((prev) => ({
                  ...prev,
                  [cardKey(card, idx)]: !prev[cardKey(card, idx)],
                }))
              }
            >
              <Text style={styles.summaryTitle}>
                {card.issuerName.trim() || `카드 ${idx + 1}`}
              </Text>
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
        <PrimaryButton
          title="카드 추가"
          variant="secondary"
          onPress={() =>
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
              setOpenCardKeys((prevOpen) => ({ ...prevOpen, [key]: true }));
              return next;
            })
          }
        />
        <PrimaryButton
          title="카드 저장"
          loading={saveMutation.isPending && saveMutation.variables === 'cards'}
          disabled={
            (saveMutation.isPending && saveMutation.variables === 'cards') ||
            !corporationId
          }
          onPress={() => {
            if (saveMutation.isPending) return;
            saveMutation.mutate('cards');
          }}
        />
      </View>

      <View style={styles.footer}>
        <PrimaryButton
          title="홈으로"
          variant="secondary"
          onPress={() => router.replace('/home' as '/closing')}
        />
        <Text style={styles.footerHint}>
          통장만 등록해도 홈에서 급여·원천세 설정을 이어갈 수 있습니다. 카드는
          업로드 전에 등록해 주세요.
        </Text>
      </View>
    </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, backgroundColor: '#fff', gap: 12 },
  title: { fontSize: 22, fontWeight: '700' },
  hint: { color: '#64748b', marginBottom: 8 },
  section: { marginTop: 8, gap: 8 },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  card: {
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 10,
    padding: 10,
    gap: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: '#fff',
  },
  row: { flexDirection: 'row', gap: 8 },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryTitle: { fontSize: 15, fontWeight: '600' },
  summaryHint: { fontSize: 12, color: '#64748b' },
  pill: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  pillActive: {
    borderColor: '#2563eb',
    backgroundColor: '#eff6ff',
  },
  fieldLabel: { fontSize: 13, color: '#334155', marginTop: 2 },
  fieldHint: { fontSize: 12, color: '#64748b', lineHeight: 17 },
  option: {
    padding: 8,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 8,
  },
  optionActive: {
    borderColor: '#2563eb',
    backgroundColor: '#eff6ff',
  },
  warn: { color: '#b45309' },
  footer: { marginTop: 16, gap: 8, paddingBottom: 24 },
  footerHint: { fontSize: 12, color: '#64748b', lineHeight: 18 },
});

