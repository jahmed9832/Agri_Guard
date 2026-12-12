import { AlertTriangle, VolumeX } from 'lucide-react-native';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { api } from '../api/client';
import { useAppStore } from '../store/useAppStore';
import { Brand } from '../theme/tokens';

export function CriticalAlertOverlay() {
  const { t } = useTranslation();
  const modal = useAppStore((s) => s.criticalModal);
  const language = useAppStore((s) => s.language);
  const setCriticalModal = useAppStore((s) => s.setCriticalModal);
  const localMode = useAppStore((s) => s.localMode);
  const localIp = useAppStore((s) => s.localIp);
  const deviceKey = useAppStore((s) => s.deviceKey);

  if (!modal) return null;

  const handleMute = async () => {
    try {
      if (localMode) {
        await api.localSendCmd(localIp, deviceKey, { cmd: 'mute', value: true });
      } else {
        await api.sendCommand(modal.deviceId, 'mute', { value: true });
      }
    } catch {}
    setCriticalModal(null);
  };

  const handleAck = async () => {
    try {
      if (localMode) {
        await api.localSendCmd(localIp, deviceKey, { cmd: 'ack_alert' });
      } else {
        await api.sendCommand(modal.deviceId, 'ack_alert', {});
      }
    } catch {}
    setCriticalModal(null);
  };

  return (
    <Modal visible transparent animationType="fade">
      <View style={styles.backdrop}>
        <View style={styles.box}>
          <AlertTriangle size={56} color="#FFFFFF" />
          <Text style={styles.device}>{modal.deviceName}</Text>
          <Text style={styles.title}>{modal.msg}</Text>
          <Text style={styles.sub}>{modal.msg2}</Text>
          <Text style={styles.advice}>{language === 'bn' ? modal.adviceBn : modal.adviceEn}</Text>

          <View style={styles.actions}>
            <Pressable style={styles.btnMute} onPress={handleMute}>
              <VolumeX size={20} color={Brand.critical} />
              <Text style={styles.btnMuteTxt}>{t('detail.mute')}</Text>
            </Pressable>
            <Pressable style={styles.btnClose} onPress={handleAck}>
              <Text style={styles.btnCloseTxt}>{t('detail.ack')}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(185, 28, 28, 0.94)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  box: { width: '100%', alignItems: 'center' },
  device: { color: '#FECACA', fontSize: 15, fontWeight: '700', marginTop: 12 },
  title: { color: '#FFFFFF', fontSize: 28, fontWeight: '900', marginTop: 8, textAlign: 'center' },
  sub: { color: '#FEE2E2', fontSize: 18, fontWeight: '700', marginTop: 4, textAlign: 'center' },
  advice: { color: '#FFFFFF', fontSize: 15, textAlign: 'center', marginTop: 16, lineHeight: 22 },
  actions: { flexDirection: 'row', gap: 12, marginTop: 28 },
  btnMute: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderRadius: 14,
  },
  btnMuteTxt: { color: Brand.critical, fontWeight: '800', fontSize: 15 },
  btnClose: {
    backgroundColor: 'rgba(0,0,0,0.3)',
    borderWidth: 1,
    borderColor: '#FFFFFF',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderRadius: 14,
  },
  btnCloseTxt: { color: '#FFFFFF', fontWeight: '800', fontSize: 15 },
});
