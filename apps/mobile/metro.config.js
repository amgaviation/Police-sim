const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const usual = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, name, platform) => {
  // RevenueCat's browser store, more than a megabyte. Phones use Apple's and Google's, so they do not carry it.
  if (platform !== 'web' && name.startsWith('@revenuecat/purchases-js')) return { type: 'empty' };
  return (usual ?? context.resolveRequest)(context, name, platform);
};
module.exports = config;
