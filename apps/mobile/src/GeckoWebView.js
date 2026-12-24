// A web page on Android, shown by Firefox's engine (GeckoPageView in
// modules/bit-shields). Takes the props of react-native-webview that Bit
// Browser uses and has the same methods, so the app can use either.

import { forwardRef, useImperativeHandle, useMemo, useRef } from 'react'
import { Platform, StyleSheet, View, processColor } from 'react-native'
import { requireNativeView, requireOptionalNativeModule } from 'expo'
import { WebView } from 'react-native-webview'

const native = Platform.OS === 'android' ? requireOptionalNativeModule('BitShields') : null

/** Does this build show pages with Firefox's engine? */
export const hasGecko = !!native?.answerLoad
const Page = hasGecko ? requireNativeView('BitShields') : null
const quiet = (p) => p?.catch?.(() => {})

const GeckoWebView = forwardRef(function GeckoWebView(props, ref) {
  const { source, containerStyle, style, nativeID = '', incognito, active = true, windowToken, contentMode, menuItems, onScroll, onShouldStartLoadWithRequest, onMessage, ...on } = props
  const page = useRef(null)
  const color = StyleSheet.flatten(style)?.backgroundColor
  useImperativeHandle(
    ref,
    () => ({
      injectJavaScript: (code) => quiet(page.current?.inject(code)),
      reload: () => quiet(page.current?.reload()),
      stopLoading: () => quiet(page.current?.stop()),
      goBack: () => quiet(page.current?.back()),
      goForward: () => quiet(page.current?.forward()),
      /** A picture of the page as a file address, or null. */
      capture: (width) => page.current?.capture(width) ?? Promise.resolve(null),
    }),
    []
  )
  const menu = useMemo(() => (menuItems || []).map(({ key, label }) => ({ key, label })), [menuItems])
  return (
    <View style={containerStyle || styles.fill}>
      <Page
        ref={page}
        style={styles.fill}
        privateTab={!!incognito}
        tabName={nativeID}
        window={windowToken || ''}
        active={active}
        desktop={contentMode === 'desktop'}
        menuItems={menu}
        pageColor={processColor(color || '#ffffff')}
        source={source}
        watchScroll={!!onScroll}
        onPageScroll={onScroll && ((e) => onScroll({ nativeEvent: { contentOffset: { x: 0, y: e.nativeEvent.y } } }))}
        onShouldStart={({ nativeEvent: r }) => {
          let ok = true
          try {
            ok = onShouldStartLoadWithRequest ? onShouldStartLoadWithRequest(r) !== false : true
          } finally {
            native.answerLoad(r.id, ok)
          }
        }}
        onMessage={onMessage}
        onLoadStart={on.onLoadStart}
        onLoadProgress={on.onLoadProgress}
        onLoadEnd={on.onLoadEnd}
        onError={on.onError}
        onNavigationStateChange={({ nativeEvent }) => on.onNavigationStateChange?.(nativeEvent)}
        onRenderProcessGone={on.onRenderProcessGone}
        onWindowClose={on.onWindowClose}
        onFullScreen={on.onFullScreen}
        onCustomMenuSelection={on.onCustomMenuSelection}
      />
    </View>
  )
})

const styles = StyleSheet.create({ fill: { flex: 1 } })

/** Web pages: Firefox's engine on Android, the phone's own on iPhone. */
export const PageView = hasGecko ? GeckoWebView : WebView
