import ExpoModulesCore

public class MeshKitModule: Module, BluetoothMeshServiceDelegate {
  private var meshService: BluetoothMeshService?

  public func definition() -> ModuleDefinition {
    Name("MeshKit")

    Events("onPeerConnected", "onPeerDisconnected", "onMessageReceived", "onStateChanged")

    AsyncFunction("start") { (nickname: String, meshId: String?) -> Bool in
      if self.meshService == nil {
        self.meshService = BluetoothMeshService()
        self.meshService?.delegate = self
      }
      try self.meshService?.start(nickname: nickname, meshId: meshId)
      return true
    }

    AsyncFunction("stop") { () -> Bool in
      self.meshService?.stop()
      return true
    }

    AsyncFunction("sendBroadcast") { (content: String, channel: String?) -> Bool in
      self.meshService?.sendBroadcast(content, channel: channel)
      return true
    }

    AsyncFunction("sendPrivate") { (content: String, peerID: String) -> Bool in
      self.meshService?.sendPrivate(content, peerID: peerID)
      return true
    }

    AsyncFunction("getPeers") { () -> [[String: Any]] in
      self.meshService?.currentPeers() ?? []
    }

    AsyncFunction("getLocalIdentity") { () -> [String: Any] in
      self.meshService?.localIdentity() ?? [:]
    }

    AsyncFunction("wipeIdentity") { () -> Bool in
      IdentityStore.wipe()
      return true
    }
  }

  public func meshService(_ service: BluetoothMeshService, didChangeState state: String) {
    sendEvent("onStateChanged", ["state": state])
  }

  public func meshService(_ service: BluetoothMeshService, didConnect peer: [String: Any]) {
    sendEvent("onPeerConnected", peer)
  }

  public func meshService(_ service: BluetoothMeshService, didDisconnect peer: [String: Any]) {
    sendEvent("onPeerDisconnected", peer)
  }

  public func meshService(_ service: BluetoothMeshService, didReceive message: [String: Any]) {
    sendEvent("onMessageReceived", message)
  }
}
