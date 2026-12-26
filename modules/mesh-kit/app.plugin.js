const { withAndroidManifest, withInfoPlist, AndroidConfig } = require('expo/config-plugins');

const BLUETOOTH_PERMISSIONS = [
  'android.permission.BLUETOOTH',
  'android.permission.BLUETOOTH_ADMIN',
  'android.permission.BLUETOOTH_SCAN',
  'android.permission.BLUETOOTH_CONNECT',
  'android.permission.BLUETOOTH_ADVERTISE',
];

function withMeshKit(config, props = {}) {
  const bluetoothAlways =
    props.bluetoothAlwaysPermission ||
    'This app uses Bluetooth to discover nearby mesh peers and exchange offline messages.';
  const bluetoothPeripheral =
    props.bluetoothPeripheralPermission ||
    'This app uses Bluetooth to advertise and connect as a mesh peer.';

  config = withInfoPlist(config, (mod) => {
    const existingAlways = mod.modResults.NSBluetoothAlwaysUsageDescription;
    const existingPeripheral = mod.modResults.NSBluetoothPeripheralUsageDescription;
    mod.modResults.NSBluetoothAlwaysUsageDescription =
      typeof existingAlways === 'string' && existingAlways.trim() ? existingAlways : bluetoothAlways;
    mod.modResults.NSBluetoothPeripheralUsageDescription =
      typeof existingPeripheral === 'string' && existingPeripheral.trim()
        ? existingPeripheral
        : bluetoothPeripheral;
    return mod;
  });

  config = withAndroidManifest(config, (mod) => {
    AndroidConfig.Permissions.ensurePermissions(mod.modResults, BLUETOOTH_PERMISSIONS);
    return mod;
  });

  return config;
}

module.exports = withMeshKit;
