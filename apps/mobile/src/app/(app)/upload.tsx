import { useMutation, useQuery } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SurfaceCard } from '@/components/SurfaceCard';
import { colors, spacing } from '@/theme/design';
import { getClosingMonthlySummary } from '@/api/endpoints/closing';
import { getPaymentSetup } from '@/api/endpoints/payment-setup';
import { uploadTransactionFile } from '@/api/endpoints/uploads';
import type { UploadType } from '@/api/types';
import { ErrorBanner } from '@/components/ErrorBanner';
import { PrimaryButton } from '@/components/PrimaryButton';
import { queryKeys } from '@/hooks/queries/keys';
import { isBankUploadUnlocked, bankUploadLockMessage } from '@/lib/monthly-task-gates';
import { currentYearMonth, formatMonthLabel } from '@/lib/month';
import { useSessionStore } from '@/stores/session.store';

type TaxFlow = 'purchase' | 'sales';

const UPLOAD_TYPE_LABEL: Record<UploadType, string> = {
  CARD_CSV: '카드 CSV',
  BANK_CSV: '은행 CSV',
  HOMETAX_EXCEL: '홈택스 Excel',
  TAX_INVOICE: '세금계산서',
  CASH_RECEIPT: '현금영수증',
};

const FOCUSED_UPLOAD_GROUPS: Array<{
  title: string;
  hint: string;
  uploadType: UploadType;
  taxFlow?: TaxFlow;
}> = [
  {
    title: '카드 내역',
    hint: '카드 사용(발생) — 통장보다 먼저',
    uploadType: 'CARD_CSV',
  },
  {
    title: '세금계산서 매입',
    hint: '비용·미지급금 발생',
    uploadType: 'HOMETAX_EXCEL',
    taxFlow: 'purchase',
  },
  {
    title: '세금계산서 매출',
    hint: '매출 레일 (업로드·보관)',
    uploadType: 'HOMETAX_EXCEL',
    taxFlow: 'sales',
  },
  {
    title: '통장 내역',
    hint: '카드값·미지급금 상계 — 가장 마지막',
    uploadType: 'BANK_CSV',
  },
];

function parseUploadType(value: string | string[] | undefined): UploadType | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (
    raw === 'CARD_CSV' ||
    raw === 'BANK_CSV' ||
    raw === 'HOMETAX_EXCEL' ||
    raw === 'TAX_INVOICE' ||
    raw === 'CASH_RECEIPT'
  ) {
    return raw;
  }
  return null;
}

function parseTaxFlow(value: string | string[] | undefined): TaxFlow | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === 'purchase' || raw === 'sales') return raw;
  return null;
}

function bankLabel(bank: {
  bankName: string;
  accountLast4: string;
  displayName: string | null;
}): string {
  const name = bank.displayName?.trim() || bank.bankName;
  return `${name} ···${bank.accountLast4}`;
}

function cardLabel(card: {
  issuerName: string;
  cardNumberLast4: string;
}): string {
  return `${card.issuerName} ···${card.cardNumberLast4}`;
}

function screenTitle(uploadType: UploadType, taxFlow: TaxFlow | null): string {
  if (uploadType === 'HOMETAX_EXCEL' && taxFlow === 'purchase') {
    return '세금계산서 매입 업로드';
  }
  if (uploadType === 'HOMETAX_EXCEL' && taxFlow === 'sales') {
    return '세금계산서 매출 업로드';
  }
  if (uploadType === 'CARD_CSV') return '카드 내역 업로드';
  if (uploadType === 'BANK_CSV') return '통장 내역 업로드';
  return '거래 업로드';
}

export default function UploadScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    uploadType?: string;
    taxFlow?: string;
  }>();
  const corporationId = useSessionStore((s) => s.corporationId);

  const paramUploadType = parseUploadType(params.uploadType);
  const paramTaxFlow = parseTaxFlow(params.taxFlow);
  const isTaxInvoiceEntry =
    paramUploadType === 'HOMETAX_EXCEL' && paramTaxFlow === null;
  const focusedMode = paramUploadType !== null && !isTaxInvoiceEntry;

  const [uploadType, setUploadType] = useState<UploadType>(
    paramUploadType ?? 'CARD_CSV',
  );
  const [taxFlow, setTaxFlow] = useState<TaxFlow | null>(paramTaxFlow);
  const [bankAccountId, setBankAccountId] = useState<string | null>(null);
  const [paymentCardId, setPaymentCardId] = useState<string | null>(null);
  const [file, setFile] = useState<{
    uri: string;
    name: string;
    mimeType: string | null;
  } | null>(null);

  const { year, month } = useMemo(() => currentYearMonth(), []);

  useEffect(() => {
    if (paramUploadType) setUploadType(paramUploadType);
    if (paramTaxFlow) setTaxFlow(paramTaxFlow);
  }, [paramUploadType, paramTaxFlow]);

  const isBankUpload = uploadType === 'BANK_CSV';
  const isCardUpload = uploadType === 'CARD_CSV';
  const needsPaymentSetup = (isBankUpload || isCardUpload) && !!corporationId;

  const paymentSetupQuery = useQuery({
    queryKey: queryKeys.paymentSetup(corporationId),
    queryFn: getPaymentSetup,
    enabled: needsPaymentSetup,
  });

  const summaryQuery = useQuery({
    queryKey: queryKeys.closingSummary(year, month),
    queryFn: () => getClosingMonthlySummary(year, month),
    enabled: !!corporationId,
  });

  const summary = summaryQuery.data;
  const isMonthClosed = summary?.isMonthClosed === true;
  const isBankUploadLocked =
    isBankUpload && summary != null && !isBankUploadUnlocked(summary);
  const isUploadBlocked = isMonthClosed || isBankUploadLocked;
  const ledgerMonthLabel = formatMonthLabel(year, month);

  const activeBanks =
    paymentSetupQuery.data?.bankAccounts.filter((b) => b.isActive) ?? [];
  const activeCreditCards =
    paymentSetupQuery.data?.cards.filter(
      (c) => c.isActive && c.cardType === 'CREDIT',
    ) ?? [];
  const needsCardPicker = isCardUpload && activeCreditCards.length > 1;

  const showBankOrderHint =
    isBankUpload &&
    (summaryQuery.data?.transactionCounts.accountingConfirmed ?? 0) === 0;

  useEffect(() => {
    if (!isBankUpload) {
      setBankAccountId(null);
    } else {
      const banks =
        paymentSetupQuery.data?.bankAccounts.filter((b) => b.isActive) ?? [];
      if (banks.length === 1) {
        setBankAccountId(banks[0]!.id);
      }
    }

    if (!isCardUpload) {
      setPaymentCardId(null);
    } else {
      const cards =
        paymentSetupQuery.data?.cards.filter(
          (c) => c.isActive && c.cardType === 'CREDIT',
        ) ?? [];
      if (cards.length === 1) {
        setPaymentCardId(cards[0]!.id);
      }
    }
  }, [isBankUpload, isCardUpload, paymentSetupQuery.data]);

  const uploadMutation = useMutation({
    mutationFn: () => {
      if (!file) throw new Error('파일을 선택해주세요.');
      const resolvedBankId =
        bankAccountId ??
        (activeBanks.length === 1 ? activeBanks[0]!.id : null);
      const resolvedCardId =
        paymentCardId ??
        (activeCreditCards.length === 1 ? activeCreditCards[0]?.id : null);

      if (isBankUpload && !resolvedBankId) {
        throw new Error('업로드할 통장을 선택해주세요.');
      }
      if (isCardUpload && needsCardPicker && !resolvedCardId) {
        throw new Error('업로드할 카드를 선택해주세요.');
      }

      return uploadTransactionFile(uploadType, file, {
        corporationBankAccountId: isBankUpload ? resolvedBankId! : undefined,
        corporationPaymentCardId: isCardUpload ? resolvedCardId ?? undefined : undefined,
        taxInvoiceDirection:
          taxFlow === 'sales'
            ? 'SALES'
            : taxFlow === 'purchase'
              ? 'PURCHASE'
              : undefined,
      });
    },
    onSuccess: (data) => {
      router.push({
        pathname: '/(app)/upload/job/[jobId]',
        params: {
          jobId: data.jobId,
          ...(taxFlow ? { taxFlow } : {}),
        },
      });
    },
  });

  async function pickFile() {
    if (isUploadBlocked) return;
    const result = await DocumentPicker.getDocumentAsync({
      copyToCacheDirectory: true,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    setFile({
      uri: asset.uri,
      name: asset.name,
      mimeType: asset.mimeType ?? null,
    });
  }

  function selectGroup(
    nextType: UploadType,
    nextTaxFlow?: TaxFlow,
  ) {
    setUploadType(nextType);
    setTaxFlow(nextTaxFlow ?? null);
    setFile(null);
  }

  const canUpload =
    !isUploadBlocked &&
    !!file &&
    (!isBankUpload ||
      activeBanks.length === 1 ||
      (!!bankAccountId && activeBanks.length > 0)) &&
    (!isCardUpload ||
      !needsCardPicker ||
      !!paymentCardId ||
      activeCreditCards.length === 1);

  const title = screenTitle(uploadType, taxFlow);

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
      <Text style={styles.title}>{title}</Text>

      {isMonthClosed ? (
        <ErrorBanner
          message={`${ledgerMonthLabel} 장부가 마감되었습니다. 추가 업로드는 마감 취소 후 가능합니다.`}
        />
      ) : isBankUploadLocked ? (
        <ErrorBanner message={bankUploadLockMessage(summary)} />
      ) : null}

      {uploadType === 'HOMETAX_EXCEL' && taxFlow ? (
        <SurfaceCard compact style={styles.hintCard}>
          <Text style={styles.flowHint}>
            {taxFlow === 'purchase'
              ? '홈택스에서 받은 매입 세금계산서 Excel을 올려주세요.'
              : '홈택스에서 받은 매출 세금계산서 Excel을 올려주세요.'}
          </Text>
        </SurfaceCard>
      ) : null}

      {showBankOrderHint ? (
        <SurfaceCard compact style={styles.warnCard}>
          <Text style={styles.orderHint}>
            카드·세금계산서를 먼저 올린 뒤 통장을 업로드하면 상계가 수월합니다.
          </Text>
        </SurfaceCard>
      ) : null}

      <SurfaceCard compact>
        {!focusedMode ? (
          <>
            <Text style={styles.label}>업로드 종류</Text>
            {(isTaxInvoiceEntry
              ? FOCUSED_UPLOAD_GROUPS.filter(
                  (group) =>
                    group.uploadType === 'HOMETAX_EXCEL' &&
                    (group.taxFlow === 'purchase' || group.taxFlow === 'sales'),
                )
              : FOCUSED_UPLOAD_GROUPS
            ).map((group) => {
              const active =
                uploadType === group.uploadType &&
                (group.taxFlow ?? null) === taxFlow;
              return (
                <Pressable
                  key={`${group.uploadType}-${group.taxFlow ?? 'default'}`}
                  style={({ pressed }) => [
                    styles.option,
                    active && styles.optionActive,
                    pressed && styles.optionPressed,
                  ]}
                  onPress={() => selectGroup(group.uploadType, group.taxFlow)}
                >
                  <Text
                    style={[
                      styles.optionTitle,
                      active && styles.optionTitleActive,
                    ]}
                  >
                    {group.title}
                  </Text>
                  <Text style={styles.optionHint}>{group.hint}</Text>
                </Pressable>
              );
            })}
          </>
        ) : (
          <Text style={styles.selectedType}>
            {UPLOAD_TYPE_LABEL[uploadType]}
            {taxFlow === 'purchase'
              ? ' · 매입'
              : taxFlow === 'sales'
                ? ' · 매출'
                : ''}
          </Text>
        )}

        {isBankUpload ? (
          <>
            <Text style={styles.label}>통장 선택</Text>
            {paymentSetupQuery.isLoading ? (
              <Text style={styles.hint}>통장 목록 불러오는 중…</Text>
            ) : activeBanks.length === 0 ? (
              <Text style={styles.warn}>
                등록된 통장이 없습니다. 법인 통장 · 카드 등록에서 통장을 먼저
                등록해 주세요.
              </Text>
            ) : (
              activeBanks.map((bank) => (
                <Pressable
                  key={bank.id}
                  style={({ pressed }) => [
                    styles.option,
                    bankAccountId === bank.id && styles.optionActive,
                    pressed && styles.optionPressed,
                  ]}
                  onPress={() => setBankAccountId(bank.id)}
                >
                  <Text
                    style={[
                      styles.optionTitle,
                      bankAccountId === bank.id && styles.optionTitleActive,
                    ]}
                  >
                    {bankLabel(bank)}
                  </Text>
                </Pressable>
              ))
            )}
          </>
        ) : null}

        {needsCardPicker ? (
          <>
            <Text style={styles.label}>카드 선택</Text>
            {paymentSetupQuery.isLoading ? (
              <Text style={styles.hint}>카드 목록 불러오는 중…</Text>
            ) : (
              activeCreditCards.map((card) => (
                <Pressable
                  key={card.id}
                  style={({ pressed }) => [
                    styles.option,
                    paymentCardId === card.id && styles.optionActive,
                    pressed && styles.optionPressed,
                  ]}
                  onPress={() => setPaymentCardId(card.id)}
                >
                  <Text
                    style={[
                      styles.optionTitle,
                      paymentCardId === card.id && styles.optionTitleActive,
                    ]}
                  >
                    {cardLabel(card)}
                  </Text>
                </Pressable>
              ))
            )}
          </>
        ) : null}

        <PrimaryButton
          title="파일 선택"
          variant="secondary"
          disabled={isUploadBlocked}
          onPress={pickFile}
        />
        {file ? (
          <Text style={styles.fileName}>{file.name}</Text>
        ) : (
          <Text style={styles.hint}>CSV / Excel 파일</Text>
        )}

        <ErrorBanner error={uploadMutation.error} />
        <PrimaryButton
          title="업로드"
          loading={uploadMutation.isPending}
          disabled={!canUpload}
          onPress={() => uploadMutation.mutate()}
        />
      </SurfaceCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.background },
  container: { padding: spacing.screen, paddingBottom: 32 },
  title: {
    fontSize: 22,
    fontWeight: '700',
    marginBottom: 16,
    color: colors.text,
  },
  hintCard: { marginBottom: spacing.gap },
  warnCard: { marginBottom: spacing.gap, backgroundColor: colors.warnBg },
  label: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 8,
    marginTop: 8,
    color: colors.textSecondary,
  },
  option: {
    padding: 16,
    backgroundColor: colors.background,
    borderRadius: 16,
    marginBottom: 8,
  },
  optionActive: { backgroundColor: colors.primarySoft },
  optionPressed: { backgroundColor: colors.primarySoft },
  optionTitle: { fontSize: 16, fontWeight: '600', color: colors.text },
  optionTitleActive: { color: colors.primary },
  optionHint: { fontSize: 13, color: colors.textMuted, marginTop: 4 },
  selectedType: { fontSize: 14, color: colors.textSecondary, marginBottom: 8 },
  flowHint: { fontSize: 14, color: colors.textSecondary, lineHeight: 20 },
  orderHint: { fontSize: 14, color: colors.warnText, lineHeight: 20 },
  fileName: { marginVertical: 8, fontSize: 14, color: colors.text },
  hint: { color: colors.textMuted, marginBottom: 8 },
  warn: { color: colors.warnText, marginBottom: 8, lineHeight: 20 },
});
