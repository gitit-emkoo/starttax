import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BottomSheet } from '@/components/BottomSheet';
import { MONTHLY_TASKS_FLOW_GUIDE } from '@/constants/monthlyTasks';
import { colors } from '@/theme/design';

type Props = {
  visible: boolean;
  onClose: () => void;
};

export function MonthlyTasksFlowGuideSheet({ visible, onClose }: Props) {
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={MONTHLY_TASKS_FLOW_GUIDE.title}
    >
      <Text style={styles.lead}>{MONTHLY_TASKS_FLOW_GUIDE.lead}</Text>
      <View style={styles.phaseList}>
        {MONTHLY_TASKS_FLOW_GUIDE.phases.map((phase) => (
          <View key={phase.label} style={styles.phaseRow}>
            <Text style={styles.phaseLabel}>{phase.label}</Text>
            <Text style={styles.phaseDesc}>{phase.desc}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.footnote}>{MONTHLY_TASKS_FLOW_GUIDE.footnote}</Text>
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
  phaseList: { gap: 14, marginBottom: 16 },
  phaseRow: { gap: 4 },
  phaseLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  phaseDesc: {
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
