// Drizzle migration dosyaları (`.sql`) paketlenebilsin diye (README §6.2).
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.sourceExts.push('sql');

module.exports = config;
