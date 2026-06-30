import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BottomSheet } from '@/components/BottomSheet';
import { PAYROLL_SECTION_FLOW_GUIDE } from '@/constants/payrollSection';
import { colors } from '@/theme/design';

type Props = {
  visible: boolean;
  onClose: () => void;
};

export function PayrollSectionFlowGuideSheet({ visible, onClose }: Props) {
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={PAYROLL_SECTION_FLOW_GUIDE.title}
    >
      <Text style={styles.lead}>{PAYROLL_SECTION_FLOW_GUIDE.lead}</Text>
      <View style={styles.stepList}>
        {PAYROLL_SECTION_FLOW_GUIDE.steps.map((step) => (
          <View key={step.label} style={styles.stepRow}>
            <Text style={styles.stepLabel}>{step.label}</Text>
            <Text style={styles.stepDesc}>{step.desc}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.footnote}>{PAYROLL_SECTION_FLOW_GUIDE.footnote}</Text>
      <Pressable style={styles.closeButton} onPress={onClose}>
        <Text style={styles.closeButtonText}>확인</Text>
      </Pressable>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  lead: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
    lineHeight: 22,
    marginBottom: 16,
  },
  stepList: { gap: 14, marginBottom: 16 },
  stepRow: { gap: 4 },
  stepLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  stepDesc: {
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  footnote: {
    fontSize: 13,
    color: colors.textMuted,
    lineHeight: 18,
    marginBottom: 20,
  },
  closeButton: {
    backgroundColor: colors.background,
    borderRadius: 16,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
});
