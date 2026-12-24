import './src/polyfills'
import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { registerRootComponent } from 'expo'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { applyThemeToC, FIRST_THEME, THEME_KEY, C } from './src/theme'

// Every screen builds its styles when its file first loads, so the saved
// pixel theme is copied into the color tokens BEFORE App (and everything it
// imports) is required. Changing the theme reloads the app.
let App = null

function Root() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    AsyncStorage.getItem(THEME_KEY)
      .then((raw) => applyThemeToC(raw ? JSON.parse(raw) : { id: FIRST_THEME }))
      .catch(() => {})
      .finally(() => {
        App = require('./App').default
        setReady(true)
      })
  }, [])
  if (!ready) return <View style={{ flex: 1, backgroundColor: C.bg }} />
  return <App />
}

registerRootComponent(Root)
