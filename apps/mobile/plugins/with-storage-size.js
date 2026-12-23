// Expo config plugin: more room for bookmarks, notes, history and tabs.
// AsyncStorage stops saving at 6 MB in total unless told otherwise.
const { withGradleProperties } = require('expo/config-plugins')

const KEY = 'AsyncStorage_db_size_in_MB'

module.exports = function withStorageSize(config) {
  return withGradleProperties(config, (cfg) => {
    cfg.modResults = [...cfg.modResults.filter((p) => p.key !== KEY), { type: 'property', key: KEY, value: '64' }]
    return cfg
  })
}
