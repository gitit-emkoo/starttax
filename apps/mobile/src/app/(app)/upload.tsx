import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SurfaceCard } from '@/components/SurfaceCard';
import { colors, spacing } from '@/theme/design';
import {
  getClosingMonthlySummary,
  postCardSalesWaive,
  postCashReceiptPurchaseWaive,
  postTaxInvoicePurchaseWaive,
  postTaxInvoiceSalesWaive,
} from '@/api/endpoints/closing';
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

type PickedFile = {
  uri: string;
  name: string;
  mimeType: string | null;
};

type WaivableAxis = {
  uploaded: boolean;
  pending: number;
  confirmed: number;
  waived: boolean;
};

const FOCUSED_UPLOAD_GROUPS: Array<{
  title: string;
  hint: string;
  uploadType: UploadType;
  taxFlow?: TaxFlow;
}> = [
  {
    title: '법인카드 사용내역',
    hint: '법인카드 매입 — 통장보다 먼저',
    uploadType: 'CARD_CSV',
  },
  {
    title: '홈택스 세금계산서 매입',
    hint: '매입 세금계산서 Excel',
    uploadType: 'HOMETAX_EXCEL',
    taxFlow: 'purchase',
  },
  {
    title: '홈택스 세금계산서 매출',
    hint: '매출 세금계산서 Excel',
    uploadType: 'HOMETAX_EXCEL',
    taxFlow: 'sales',
  },
  {
    title: '홈택스 현금영수증 매입',
    hint: '현금 지출 매입 (15)',
    uploadType: 'CASH_RECEIPT',
  },
  {
    title: '홈택스 카드/현금 매출',
    hint: 'B2C 매출 (3)',
    uploadType: 'HOMETAX_CARD_SALES',
  },
  {
    title: '법인 통장 내역',
    hint: '카드값·미지급금 상계 — 가장 마지막',
    uploadType: 'BANK_CSV',
  },
];

const TAX_INVOICE_LEG_WAIVE = {
  purchase: {
    title: '매입 세금계산서 없음',
    message: (m: string) =>
      `${m} 수취한 매입 세금계산서가 없나요?\n\n확인하면 매입 쪽 할일을 「없음」으로 처리합니다. 나중에 자료가 생기면 마감 취소 후 업로드할 수 있어요.`,
    button: '이번 달 매입 세금계산서 없음',
    waivedTitle: (m: string) => `${m} 매입 세금계산서 없음`,
    waivedHint:
      '이번 달 매입 세금계산서가 없는 것으로 기록됐습니다. 매출 쪽은 아래에서 이어서 처리해 주세요.',
    mutate: postTaxInvoicePurchaseWaive,
  },
  sales: {
    title: '매출 세금계산서 없음',
    message: (m: string) =>
      `${m} 발급한 매출 세금계산서가 없나요?\n\n확인하면 매출 쪽 할일을 「없음」으로 처리합니다. 나중에 자료가 생기면 마감 취소 후 업로드할 수 있어요.`,
    button: '이번 달 매출 세금계산서 없음',
    waivedTitle: (m: string) => `${m} 매출 세금계산서 없음`,
    waivedHint:
      '이번 달 매출 세금계산서가 없는 것으로 기록됐습니다. 매입 쪽은 위에서 이어서 처리해 주세요.',
    mutate: postTaxInvoiceSalesWaive,
  },
} as const;

function parseUploadType(value: string | string[] | undefined): UploadType | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (
    raw === 'CARD_CSV' ||
    raw === 'BANK_CSV' ||
    raw === 'HOMETAX_EXCEL' ||
    raw === 'HOMETAX_CARD_SALES' ||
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
  if (uploadType === 'HOMETAX_EXCEL' && taxFlow === null) {
    return '홈택스 세금계산서 업로드';
  }
  if (uploadType === 'HOMETAX_EXCEL' && taxFlow === 'purchase') {
    return '홈택스 세금계산서 매입 업로드';
  }
  if (uploadType === 'HOMETAX_EXCEL' && taxFlow === 'sales') {
    return '홈택스 세금계산서 매출 업로드';
  }
  if (uploadType === 'CARD_CSV') return '법인카드 사용내역 업로드';
  if (uploadType === 'HOMETAX_CARD_SALES') return '홈택스 카드/현금 매출 업로드';
  if (uploadType === 'CASH_RECEIPT') return '홈택스 현금영수증 매입 업로드';
  if (uploadType === 'BANK_CSV') return '법인 통장 내역 업로드';
  return '거래 업로드';
}

type SimpleWaiveKind = 'card_sales' | 'cash_receipt_purchase';

const SIMPLE_WAIVE_CONFIG: Record<
  SimpleWaiveKind,
  {
    title: string;
    message: (monthLabel: string) => string;
    button: string;
    waivedTitle: (monthLabel: string) => string;
    waivedHint: string;
    mutate: (year: number, month: number) => Promise<{ waivedAt: string }>;
  }
> = {
  card_sales: {
    title: '카드·현금 매출 없음',
    message: (m) =>
      `${m} B2C 카드·현금 매출이 없나요?\n\n확인하면 이번 달 할일에서 「해당 없음」으로 처리됩니다. 나중에 자료가 생기면 마감 취소 후 업로드할 수 있어요.`,
    button: '이번 달 카드·현금 매출 없음',
    waivedTitle: (m) => `${m} 카드·현금 매출 없음으로 처리했어요`,
    waivedHint:
      'B2C 매출이 없는 것으로 기록됐습니다. 나중에 자료가 생기면 마감 취소 후 업로드할 수 있어요.',
    mutate: postCardSalesWaive,
  },
  cash_receipt_purchase: {
    title: '현금영수증 매입 없음',
    message: (m) =>
      `${m} 현금영수증 매입이 없나요?\n\n확인하면 이번 달 할일에서 「해당 없음」으로 처리됩니다. 나중에 자료가 생기면 마감 취소 후 업로드할 수 있어요.`,
    button: '이번 달 현금영수증 매입 없음',
    waivedTitle: (m) => `${m} 현금영수증 매입 없음으로 처리했어요`,
    waivedHint:
      '현금영수증 매입이 없는 것으로 기록됐습니다. 나중에 자료가 생기면 마감 취소 후 업로드할 수 있어요.',
    mutate: postCashReceiptPurchaseWaive,
  },
};

function TaxInvoiceLegUploadCard({
  leg,
  sectionTitle,
  guide,
  axis,
  year,
  month,
  monthLabel,
  isMonthClosed,
}: {
  leg: TaxFlow;
  sectionTitle: string;
  guide: string;
  axis: WaivableAxis | undefined;
  year: number;
  month: number;
  monthLabel: string;
  isMonthClosed: boolean;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [file, setFile] = useState<PickedFile | null>(null);
  const waived = axis?.waived === true;
  const waiveConfig = TAX_INVOICE_LEG_WAIVE[leg];

  const uploadMutation = useMutation({
    mutationFn: () => {
      if (!file) throw new Error('파일을 선택해주세요.');
      return uploadTransactionFile('HOMETAX_EXCEL', file, {
        taxInvoiceDirection: leg === 'sales' ? 'SALES' : 'PURCHASE',
      });
    },
    onSuccess: (data) => {
      router.push({
        pathname: '/(app)/upload/job/[jobId]',
        params: {
          jobId: data.jobId,
          taxFlow: leg,
        },
      });
    },
  });

  const waiveMutation = useMutation({
    mutationFn: () => waiveConfig.mutate(year, month),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.closingSummary(year, month),
      });
    },
  });

  function confirmWaive() {
    Alert.alert(waiveConfig.title, waiveConfig.message(monthLabel), [
      { text: '취소', style: 'cancel' },
      {
        text: '없음으로 처리',
        onPress: () => waiveMutation.mutate(),
      },
    ]);
  }

  async function pickFile() {
    if (isMonthClosed || waived) return;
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

  if (waived) {
    return (
      <SurfaceCard compact style={styles.waivedCard}>
        <Text style={styles.waivedBadge}>해당 없음</Text>
        <Text style={styles.sectionTitle}>{sectionTitle}</Text>
        <Text style={styles.waivedTitle}>
          {waiveConfig.waivedTitle(monthLabel)}
        </Text>
        <Text style={styles.waivedHint}>{waiveConfig.waivedHint}</Text>
      </SurfaceCard>
    );
  }

  const legStatus =
    axis?.uploaded && axis.pending === 0 && axis.confirmed > 0
      ? '완료'
      : axis?.uploaded && axis.pending > 0
        ? '확인 필요'
        : null;

  return (
    <SurfaceCard compact style={styles.sectionCard}>
      <Text style={styles.sectionTitle}>{sectionTitle}</Text>
      <Text style={styles.flowHint}>{guide}</Text>
      {legStatus ? (
        <Text style={styles.legStatus}>상태: {legStatus}</Text>
      ) : null}

      <PrimaryButton
        title="파일 선택"
        disabled={isMonthClosed}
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
        disabled={isMonthClosed || !file}
        onPress={() => uploadMutation.mutate()}
      />

      {!isMonthClosed ? (
        <>
          <PrimaryButton
            title={waiveConfig.button}
            variant="accent"
            loading={waiveMutation.isPending}
            onPress={confirmWaive}
          />
          <ErrorBanner error={waiveMutation.error} />
        </>
      ) : null}
    </SurfaceCard>
  );
}

export default function UploadScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{
    uploadType?: string;
    taxFlow?: string;
  }>();
  const corporationId = useSessionStore((s) => s.corporationId);

  const paramUploadType = parseUploadType(params.uploadType);
  const paramTaxFlow = parseTaxFlow(params.taxFlow);
  const isTaxInvoiceHub =
    paramUploadType === 'HOMETAX_EXCEL' && paramTaxFlow === null;
  const focusedMode = paramUploadType !== null && !isTaxInvoiceHub;

  const [uploadType, setUploadType] = useState<UploadType>(
    paramUploadType ?? 'CARD_CSV',
  );
  const [taxFlow, setTaxFlow] = useState<TaxFlow | null>(paramTaxFlow);
  const [bankAccountId, setBankAccountId] = useState<string | null>(null);
  const [paymentCardId, setPaymentCardId] = useState<string | null>(null);
  const [file, setFile] = useState<PickedFile | null>(null);

  const { year, month } = useMemo(() => currentYearMonth(), []);

  useEffect(() => {
    if (paramUploadType) setUploadType(paramUploadType);
    if (paramTaxFlow) setTaxFlow(paramTaxFlow);
  }, [paramUploadType, paramTaxFlow]);

  const isBankUpload = uploadType === 'BANK_CSV';
  const isCardUpload = uploadType === 'CARD_CSV';
  const isCardSalesUpload = uploadType === 'HOMETAX_CARD_SALES';
  const isCashReceiptUpload = uploadType === 'CASH_RECEIPT';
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
  const focusedTaxLeg =
    uploadType === 'HOMETAX_EXCEL' && taxFlow ? taxFlow : null;
  const focusedTaxLegWaived =
    focusedTaxLeg === 'purchase'
      ? summary?.expenseOccurrence?.taxInvoicePurchase?.waived === true
      : focusedTaxLeg === 'sales'
        ? summary?.expenseOccurrence?.taxInvoiceSales?.waived === true
        : false;
  const isMonthClosed = summary?.isMonthClosed === true;
  const cardSalesWaived =
    summary?.expenseOccurrence?.cardSales?.waived === true;
  const cashReceiptPurchaseWaived =
    summary?.expenseOccurrence?.cashReceiptPurchase?.waived === true;
  const activeSimpleWaiveKind: SimpleWaiveKind | null = isCardSalesUpload
    ? 'card_sales'
    : isCashReceiptUpload
      ? 'cash_receipt_purchase'
      : null;
  const isSimpleWaived =
    (activeSimpleWaiveKind === 'card_sales' && cardSalesWaived) ||
    (activeSimpleWaiveKind === 'cash_receipt_purchase' &&
      cashReceiptPurchaseWaived);
  const isBankUploadLocked =
    isBankUpload && summary != null && !isBankUploadUnlocked(summary);
  const isUploadBlocked = isMonthClosed || isBankUploadLocked;
  const isWaivableUploadBlocked =
    activeSimpleWaiveKind != null && (isMonthClosed || isSimpleWaived);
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

  const waiveMutation = useMutation({
    mutationFn: (kind: SimpleWaiveKind) =>
      SIMPLE_WAIVE_CONFIG[kind].mutate(year, month),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.closingSummary(year, month),
      });
      router.back();
    },
  });

  const focusedTaxWaiveMutation = useMutation({
    mutationFn: () => {
      if (focusedTaxLeg === 'sales') return postTaxInvoiceSalesWaive(year, month);
      return postTaxInvoicePurchaseWaive(year, month);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.closingSummary(year, month),
      });
      router.back();
    },
  });

  function confirmFocusedTaxWaive() {
    if (!focusedTaxLeg) return;
    const config = TAX_INVOICE_LEG_WAIVE[focusedTaxLeg];
    Alert.alert(config.title, config.message(ledgerMonthLabel), [
      { text: '취소', style: 'cancel' },
      {
        text: '없음으로 처리',
        onPress: () => focusedTaxWaiveMutation.mutate(),
      },
    ]);
  }

  function confirmSimpleWaive(kind: SimpleWaiveKind) {
    const config = SIMPLE_WAIVE_CONFIG[kind];
    Alert.alert(config.title, config.message(ledgerMonthLabel), [
      { text: '취소', style: 'cancel' },
      {
        text: '없음으로 처리',
        onPress: () => waiveMutation.mutate(kind),
      },
    ]);
  }

  async function pickFile() {
    if (isUploadBlocked || isWaivableUploadBlocked) return;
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

  function selectGroup(nextType: UploadType, nextTaxFlow?: TaxFlow) {
    setUploadType(nextType);
    setTaxFlow(nextTaxFlow ?? null);
    setFile(null);
  }

  const canUpload =
    !isUploadBlocked &&
    !isWaivableUploadBlocked &&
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
    <>
      <Stack.Screen options={{ title }} />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
        {isMonthClosed ? (
          <ErrorBanner
            message={`${ledgerMonthLabel} 장부가 마감되었습니다. 추가 업로드는 마감 취소 후 가능합니다.`}
          />
        ) : isBankUploadLocked ? (
          <ErrorBanner message={bankUploadLockMessage(summary)} />
        ) : null}

        {isTaxInvoiceHub ? (
          <>
            <TaxInvoiceLegUploadCard
              leg="purchase"
              sectionTitle="매입 세금계산서"
              guide="홈택스에서 받은 매입 세금계산서 Excel을 올려주세요. 이번 달 거래가 없으면 아래 없음 버튼을 눌러 주세요."
              axis={summary?.expenseOccurrence?.taxInvoicePurchase}
              year={year}
              month={month}
              monthLabel={ledgerMonthLabel}
              isMonthClosed={isMonthClosed}
            />
            <TaxInvoiceLegUploadCard
              leg="sales"
              sectionTitle="매출 세금계산서"
              guide="홈택스에서 받은 매출 세금계산서 Excel을 올려주세요. 이번 달 거래가 없으면 아래 없음 버튼을 눌러 주세요."
              axis={summary?.expenseOccurrence?.taxInvoiceSales}
              year={year}
              month={month}
              monthLabel={ledgerMonthLabel}
              isMonthClosed={isMonthClosed}
            />
          </>
        ) : (
          <>
            {uploadType === 'HOMETAX_EXCEL' && taxFlow ? (
              <SurfaceCard compact style={styles.hintCard}>
                <Text style={styles.flowHint}>
                  {taxFlow === 'purchase'
                    ? '홈택스에서 받은 매입 세금계산서 Excel을 올려주세요. 이번 달 거래가 없으면 아래 없음 버튼을 눌러 주세요.'
                    : '홈택스에서 받은 매출 세금계산서 Excel을 올려주세요. 이번 달 거래가 없으면 아래 없음 버튼을 눌러 주세요.'}
                </Text>
              </SurfaceCard>
            ) : null}

            {isCardUpload ? (
              <SurfaceCard compact style={styles.hintCard}>
                <Text style={styles.flowHint}>
                  등록한 법인카드 카드사 사이트에서 이번 달 사용내역을 다운받아
                  올려주세요. 카드가 여러 장이면 카드별로 나눠 업로드해 주세요.
                </Text>
              </SurfaceCard>
            ) : null}

            {isCashReceiptUpload && !cashReceiptPurchaseWaived ? (
              <SurfaceCard compact style={styles.hintCard}>
                <Text style={styles.flowHint}>
                  홈택스 → 조회/발급 → 「현금영수증」 매입 내역 Excel을
                  올려주세요. 이번 달 현금 지출이 없으면 아래 「없음」으로
                  처리하세요.
                </Text>
              </SurfaceCard>
            ) : null}

            {isCardSalesUpload && !cardSalesWaived ? (
              <SurfaceCard compact style={styles.hintCard}>
                <Text style={styles.flowHint}>
                  홈택스 → 조회/발급 → 「신용카드·현금영수증 매출」에서 받은
                  Excel을 올려주세요. B2C 매출이 없으면 아래 「없음」으로
                  처리하세요.
                </Text>
              </SurfaceCard>
            ) : null}

            {focusedTaxLeg && focusedTaxLegWaived ? (
              <SurfaceCard compact style={styles.waivedCard}>
                <Text style={styles.waivedBadge}>해당 없음</Text>
                <Text style={styles.waivedTitle}>
                  {TAX_INVOICE_LEG_WAIVE[focusedTaxLeg].waivedTitle(
                    ledgerMonthLabel,
                  )}
                </Text>
                <Text style={styles.waivedHint}>
                  {TAX_INVOICE_LEG_WAIVE[focusedTaxLeg].waivedHint}
                </Text>
              </SurfaceCard>
            ) : null}

            {activeSimpleWaiveKind && isSimpleWaived ? (
              <SurfaceCard compact style={styles.waivedCard}>
                <Text style={styles.waivedBadge}>해당 없음</Text>
                <Text style={styles.waivedTitle}>
                  {SIMPLE_WAIVE_CONFIG[activeSimpleWaiveKind].waivedTitle(
                    ledgerMonthLabel,
                  )}
                </Text>
                <Text style={styles.waivedHint}>
                  {SIMPLE_WAIVE_CONFIG[activeSimpleWaiveKind].waivedHint}
                </Text>
              </SurfaceCard>
            ) : null}

            {showBankOrderHint ? (
              <SurfaceCard compact style={styles.warnCard}>
                <Text style={styles.orderHint}>
                  카드·세금계산서를 먼저 올린 뒤 통장을 업로드하면 상계가
                  수월합니다.
                </Text>
              </SurfaceCard>
            ) : null}

            {isSimpleWaived || focusedTaxLegWaived ? null : (
              <SurfaceCard compact>
                {!focusedMode ? (
                  <>
                    <Text style={styles.label}>업로드 종류</Text>
                    {FOCUSED_UPLOAD_GROUPS.map((group) => {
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
                          onPress={() =>
                            selectGroup(group.uploadType, group.taxFlow)
                          }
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
                ) : null}

                {isBankUpload ? (
                  <>
                    <Text style={styles.label}>통장 선택</Text>
                    {paymentSetupQuery.isLoading ? (
                      <Text style={styles.hint}>통장 목록 불러오는 중…</Text>
                    ) : activeBanks.length === 0 ? (
                      <Text style={styles.warn}>
                        등록된 통장이 없습니다. 법인 통장 · 카드 등록에서 통장을
                        먼저 등록해 주세요.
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
                              bankAccountId === bank.id &&
                                styles.optionTitleActive,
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
                              paymentCardId === card.id &&
                                styles.optionTitleActive,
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
                  disabled={isUploadBlocked || isWaivableUploadBlocked}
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

                {focusedTaxLeg && !isMonthClosed ? (
                  <>
                    <PrimaryButton
                      title={TAX_INVOICE_LEG_WAIVE[focusedTaxLeg].button}
                      variant="accent"
                      loading={focusedTaxWaiveMutation.isPending}
                      onPress={confirmFocusedTaxWaive}
                    />
                    <ErrorBanner error={focusedTaxWaiveMutation.error} />
                  </>
                ) : null}

                {activeSimpleWaiveKind && !isMonthClosed && !isSimpleWaived ? (
                  <>
                    <Text style={styles.orDivider}>또는</Text>
                    <PrimaryButton
                      title={SIMPLE_WAIVE_CONFIG[activeSimpleWaiveKind].button}
                      variant="secondary"
                      loading={waiveMutation.isPending}
                      onPress={() => confirmSimpleWaive(activeSimpleWaiveKind)}
                    />
                    <ErrorBanner error={waiveMutation.error} />
                  </>
                ) : null}
              </SurfaceCard>
            )}
          </>
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.background },
  container: { padding: spacing.screen, paddingBottom: 32, gap: spacing.gap },
  sectionCard: { gap: spacing.gap },
  hintCard: { marginBottom: 0 },
  waivedCard: {
    backgroundColor: colors.okBg,
    gap: 6,
  },
  waivedBadge: {
    alignSelf: 'flex-start',
    fontSize: 11,
    fontWeight: '700',
    color: colors.okText,
    backgroundColor: colors.surface,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    marginBottom: 4,
    overflow: 'hidden',
  },
  sectionTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  waivedTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
    lineHeight: 22,
  },
  waivedHint: {
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  warnCard: { backgroundColor: colors.warnBg },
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
  flowHint: { fontSize: 14, color: colors.textSecondary, lineHeight: 20 },
  legStatus: { fontSize: 13, color: colors.textMuted },
  orderHint: { fontSize: 14, color: colors.warnText, lineHeight: 20 },
  fileName: { marginVertical: 8, fontSize: 14, color: colors.text },
  hint: { color: colors.textMuted, marginBottom: 8 },
  orDivider: {
    textAlign: 'center',
    color: colors.textMuted,
    fontSize: 13,
    marginVertical: 12,
  },
  warn: { color: colors.warnText, marginBottom: 8, lineHeight: 20 },
});
