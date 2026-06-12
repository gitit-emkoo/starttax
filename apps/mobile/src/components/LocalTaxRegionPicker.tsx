import { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  formatLocalTaxSigungu,
  isLocalTaxSigunguRequired,
  listLocalTaxSido,
  listLocalTaxSigungu,
  parseLocalTaxSigungu,
  resolveLocalTaxAuthority,
  shortSidoLabel,
} from '@/lib/local-tax-regions.util';

type Props = {
  value: string;
  onChange: (fullLabel: string) => void;
};

type DropdownKind = 'sido' | 'sigungu' | null;

function defaultSelection() {
  const sido = listLocalTaxSido()[0] ?? '';
  if (!isLocalTaxSigunguRequired(sido)) return { sido, sigungu: '' };
  const sigungu = listLocalTaxSigungu(sido)[0] ?? '';
  return { sido, sigungu };
}

function selectionLabel(sido: string, sigungu: string): string {
  if (!isLocalTaxSigunguRequired(sido)) return sido;
  return formatLocalTaxSigungu(sido, sigungu);
}

function RegionDropdown({
  label,
  displayText,
  disabled,
  onPress,
}: {
  label: string;
  displayText: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <View style={styles.dropdownWrap}>
      <Text style={styles.dropdownLabel}>{label}</Text>
      <Pressable
        style={[styles.dropdownButton, disabled && styles.dropdownButtonDisabled]}
        onPress={onPress}
        disabled={disabled}
      >
        <Text
          style={[styles.dropdownValue, disabled && styles.dropdownValueDisabled]}
          numberOfLines={2}
        >
          {displayText}
        </Text>
        <Text style={styles.dropdownChevron}>▼</Text>
      </Pressable>
    </View>
  );
}

export function LocalTaxRegionPicker({ value, onChange }: Props) {
  const fallback = useMemo(() => defaultSelection(), []);
  const parsed = useMemo(() => parseLocalTaxSigungu(value), [value]);
  const [sido, setSido] = useState(parsed?.sido ?? fallback.sido);
  const [sigungu, setSigungu] = useState(parsed?.sigungu ?? fallback.sigungu);
  const [openKind, setOpenKind] = useState<DropdownKind>(null);

  const sidoOptions = useMemo(() => listLocalTaxSido(), []);
  const sigunguOptions = useMemo(() => listLocalTaxSigungu(sido), [sido]);
  const sigunguRequired = isLocalTaxSigunguRequired(sido);

  useEffect(() => {
    if (!parsed) return;
    setSido(parsed.sido);
    setSigungu(parsed.sigungu);
  }, [parsed?.sido, parsed?.sigungu]);

  const authorityLabel = resolveLocalTaxAuthority(selectionLabel(sido, sigungu));

  function emitSelection(nextSido: string, nextSigungu: string) {
    onChange(selectionLabel(nextSido, nextSigungu));
  }

  function handleSidoChange(nextSido: string) {
    setSido(nextSido);
    const nextSigungu = isLocalTaxSigunguRequired(nextSido)
      ? (listLocalTaxSigungu(nextSido)[0] ?? '')
      : '';
    setSigungu(nextSigungu);
    emitSelection(nextSido, nextSigungu);
    setOpenKind(null);
  }

  function handleSigunguChange(nextSigungu: string) {
    setSigungu(nextSigungu);
    emitSelection(sido, nextSigungu);
    setOpenKind(null);
  }

  const modalTitle =
    openKind === 'sido' ? '시·도 선택' : openKind === 'sigungu' ? '시·군·구 선택' : '';
  const modalOptions =
    openKind === 'sido'
      ? sidoOptions.map((option) => ({ key: option, label: shortSidoLabel(option), value: option }))
      : openKind === 'sigungu'
        ? sigunguOptions.map((option) => ({ key: option, label: option, value: option }))
        : [];
  const modalSelected = openKind === 'sido' ? sido : openKind === 'sigungu' ? sigungu : '';

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <RegionDropdown
          label="시·도"
          displayText={shortSidoLabel(sido)}
          onPress={() => setOpenKind('sido')}
        />
        <RegionDropdown
          label="시·군·구"
          displayText={sigunguRequired ? sigungu : '시 단위 관할'}
          disabled={!sigunguRequired}
          onPress={() => setOpenKind('sigungu')}
        />
      </View>
      <Text style={styles.preview}>과세 관할: {value ? resolveLocalTaxAuthority(value) : authorityLabel}</Text>

      <Modal
        visible={openKind !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setOpenKind(null)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setOpenKind(null)}>
          <Pressable style={styles.modalSheet} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.modalTitle}>{modalTitle}</Text>
            <ScrollView style={styles.modalList} keyboardShouldPersistTaps="handled">
              {modalOptions.map((option) => {
                const active = modalSelected === option.value;
                return (
                  <Pressable
                    key={option.key}
                    style={[styles.modalOption, active && styles.modalOptionActive]}
                    onPress={() =>
                      openKind === 'sido'
                        ? handleSidoChange(option.value)
                        : handleSigunguChange(option.value)
                    }
                  >
                    <Text
                      style={[styles.modalOptionText, active && styles.modalOptionTextActive]}
                    >
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <Pressable style={styles.modalClose} onPress={() => setOpenKind(null)}>
              <Text style={styles.modalCloseText}>닫기</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8, marginBottom: 12 },
  row: { flexDirection: 'row', gap: 10 },
  dropdownWrap: { flex: 1, minWidth: 0 },
  dropdownLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
    marginBottom: 6,
  },
  dropdownButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    backgroundColor: '#fff',
    paddingHorizontal: 12,
    paddingVertical: 12,
    minHeight: 48,
  },
  dropdownButtonDisabled: {
    backgroundColor: '#f8fafc',
  },
  dropdownValue: {
    flex: 1,
    fontSize: 14,
    color: '#0f172a',
    lineHeight: 20,
  },
  dropdownValueDisabled: {
    color: '#94a3b8',
  },
  dropdownChevron: {
    fontSize: 10,
    color: '#64748b',
  },
  preview: { fontSize: 12, color: '#64748b' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    padding: 24,
  },
  modalSheet: {
    backgroundColor: '#fff',
    borderRadius: 12,
    maxHeight: '70%',
    overflow: 'hidden',
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0f172a',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 8,
  },
  modalList: {
    maxHeight: 360,
  },
  modalOption: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e2e8f0',
  },
  modalOptionActive: {
    backgroundColor: '#eff6ff',
  },
  modalOptionText: {
    fontSize: 15,
    color: '#334155',
  },
  modalOptionTextActive: {
    color: '#1d4ed8',
    fontWeight: '600',
  },
  modalClose: {
    alignItems: 'center',
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#e2e8f0',
  },
  modalCloseText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#64748b',
  },
});
