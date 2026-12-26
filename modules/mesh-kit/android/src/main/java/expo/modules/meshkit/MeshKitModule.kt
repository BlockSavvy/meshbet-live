package expo.modules.meshkit

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class MeshKitModule : Module(), MeshDelegate {
  private var meshService: BluetoothMeshService? = null

  override fun definition() = ModuleDefinition {
    Name("MeshKit")

    Events("onPeerConnected", "onPeerDisconnected", "onMessageReceived", "onStateChanged")

    AsyncFunction("start") { nickname: String, meshId: String? ->
      val context = appContext.reactContext ?: throw IllegalStateException("React context unavailable")
      if (meshService == null) {
        meshService = BluetoothMeshService(context).also { it.delegate = this@MeshKitModule }
      }
      meshService?.start(nickname, meshId)
      true
    }

    AsyncFunction("stop") {
      meshService?.stop()
      true
    }

    AsyncFunction("sendBroadcast") { content: String, channel: String? ->
      meshService?.sendBroadcast(content, channel)
      true
    }

    AsyncFunction("sendPrivate") { content: String, peerID: String ->
      meshService?.sendPrivate(content, peerID)
      true
    }

    AsyncFunction("getPeers") {
      meshService?.peers() ?: emptyList<Map<String, Any?>>()
    }

    AsyncFunction("getLocalIdentity") {
      meshService?.localIdentity() ?: emptyMap<String, Any?>()
    }

    AsyncFunction("getBluetoothStatus") {
      meshService?.bluetoothStatus() ?: "unknown"
    }

    AsyncFunction("wipeIdentity") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      IdentityStore(context).wipe()
      true
    }
  }

  override fun onState(state: String) {
    sendEvent(
      "onStateChanged",
      mapOf(
        "state" to state,
        "bluetooth" to (meshService?.bluetoothStatus() ?: "unknown"),
      )
    )
  }

  override fun onPeerConnected(peer: Map<String, Any?>) {
    sendEvent("onPeerConnected", peer)
  }

  override fun onPeerDisconnected(peer: Map<String, Any?>) {
    sendEvent("onPeerDisconnected", peer)
  }

  override fun onMessage(message: Map<String, Any?>) {
    sendEvent("onMessageReceived", message)
  }
}
