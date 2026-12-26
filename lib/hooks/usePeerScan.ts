import { useCallback, useEffect, useRef, useState } from 'react';
import { bitchatService, BitchatPeer } from '@/lib/services/bitchat';
import {
  PeerScanController,
  initialPeerScanSnapshot,
  peerScanStatusCopy,
  type PeerScanSnapshot,
} from '@/lib/services/peerScan';

export function usePeerScan(options?: { autoStart?: boolean }) {
  const autoStart = options?.autoStart ?? false;
  const [snapshot, setSnapshot] = useState<PeerScanSnapshot>(initialPeerScanSnapshot);
  const [peers, setPeers] = useState<BitchatPeer[]>([]);
  const controllerRef = useRef<PeerScanController | null>(null);

  useEffect(() => {
    const controller = new PeerScanController({
      startDiscovery: () => bitchatService.startDiscovery(),
      isRunning: () => bitchatService.running,
      getBluetoothStatus: () => bitchatService.getBluetoothStatus(),
      getMeshState: () => bitchatService.getMeshState(),
      onBluetoothStatusChange: (listener) => bitchatService.onBluetoothStatusChange(listener),
      onMeshStateChange: (listener) => bitchatService.onMeshStateChange(listener),
    });
    controllerRef.current = controller;
    const unsubSnapshot = controller.subscribe(setSnapshot);

    const unsubPeer = bitchatService.onPeerConnected((peer) => {
      setPeers((prev) => {
        if (prev.find((item) => item.peerID === peer.peerID)) return prev;
        return [...prev, peer];
      });
    });
    const unsubDisconnect = bitchatService.onPeerDisconnected((peer) => {
      setPeers((prev) => prev.filter((item) => item.peerID !== peer.peerID));
    });

    void bitchatService.hydratePeers().then(() => {
      setPeers(bitchatService.connectedPeers);
    });

    if (autoStart) {
      void controller.start();
    }

    return () => {
      unsubSnapshot();
      unsubPeer();
      unsubDisconnect();
      controller.dispose();
      controllerRef.current = null;
    };
  }, [autoStart]);

  const start = useCallback(async () => {
    setPeers([]);
    await controllerRef.current?.start();
    const hydrated = bitchatService.connectedPeers;
    if (hydrated.length > 0) {
      setPeers((prev) => {
        const merged = [...prev];
        hydrated.forEach((peer) => {
          if (!merged.find((item) => item.peerID === peer.peerID)) {
            merged.push(peer);
          }
        });
        return merged;
      });
    }
  }, []);

  const stop = useCallback(() => {
    controllerRef.current?.stop();
  }, []);

  const rescan = useCallback(async () => {
    setPeers([]);
    await controllerRef.current?.rescan();
  }, []);

  const copy = peerScanStatusCopy(snapshot, peers.length);

  return {
    snapshot,
    scanning: snapshot.scanning,
    peers,
    title: copy.title,
    subtitle: copy.subtitle,
    start,
    stop,
    rescan,
  };
}
