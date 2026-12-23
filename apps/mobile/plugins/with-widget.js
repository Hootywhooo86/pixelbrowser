// Expo config plugin: the Android home screen widget (search box, voice search
// and a new private tab). BitWidget in modules/bit-shields fills it in; this
// writes what has to be in the app itself: the layout, the pictures (the app's
// own pixel icons) and the manifest entry.

const fs = require('fs')
const path = require('path')
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins')

// The night colours of src/themes.js: a widget can't follow the app's theme.
const N = { outline: '#07060f', field: '#0f0d1f', panel: '#1a1733', face: '#28244d', edge: '#3b366e', muted: '#aaa5d8' }
const PROVIDER = 'expo.modules.bitshields.BitWidget'
const DENSITIES = { mdpi: 'x1', xhdpi: 'x2', xxhdpi: 'x3', xxxhdpi: 'x4' }
const ICONS = { bit_widget_ic_search: 'i24/search', bit_widget_ic_mic: 'i24/mic', bit_widget_ic_private: 'i32/private' }

const xml = (body) => `<?xml version="1.0" encoding="utf-8"?>\n<!-- Written by plugins/with-widget.js -->\n${body}\n`

/** A pixel frame like src/pixel/PixelFrame.js: stepped corners, light top, dark bottom. */
function frame(face, top, bottom, pressed) {
  const item = (color, l, t, r, b) => `  <item android:left="${l}dp" android:top="${t}dp" android:right="${r}dp" android:bottom="${b}dp"><shape android:shape="rectangle"><solid android:color="${color}" /></shape></item>`
  const list = (f) =>
    [
      item(N.outline, 4, 0, 4, 0),
      item(N.outline, 0, 4, 0, 4),
      item(N.outline, 2, 2, 2, 2),
      item(bottom, 4, 2, 4, 2),
      item(top, 4, 2, 4, 4),
      item(f, 4, 4, 4, 4),
      item(f, 2, 4, 2, 4),
    ].join('\n')
  if (!pressed) return xml(`<layer-list xmlns:android="http://schemas.android.com/apk/res/android">\n${list(face)}\n</layer-list>`)
  return xml(`<selector xmlns:android="http://schemas.android.com/apk/res/android">
<item android:state_pressed="true"><layer-list>\n${list(pressed)}\n</layer-list></item>
<item><layer-list>\n${list(face)}\n</layer-list></item>
</selector>`)
}

const button = (id, icon, label, size) => `    <ImageView
      android:id="@+id/${id}"
      android:layout_width="52dp"
      android:layout_height="52dp"
      android:layout_marginStart="8dp"
      android:background="@drawable/bit_widget_button"
      android:clickable="true"
      android:contentDescription="@string/${label}"
      android:focusable="true"
      android:padding="${(52 - size) / 2}dp"
      android:src="@drawable/${icon}" />`

const files = {
  'drawable/bit_widget_panel.xml': frame(N.panel, N.edge, N.field),
  'drawable/bit_widget_field.xml': frame(N.field, N.outline, N.edge, N.face),
  'drawable/bit_widget_button.xml': frame(N.face, N.edge, N.panel, N.edge),
  'layout/bit_widget.xml': xml(`<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android"
  android:id="@android:id/background"
  android:layout_width="match_parent"
  android:layout_height="match_parent">
  <LinearLayout
    android:layout_width="match_parent"
    android:layout_height="68dp"
    android:layout_gravity="center"
    android:background="@drawable/bit_widget_panel"
    android:gravity="center_vertical"
    android:orientation="horizontal"
    android:padding="8dp">
    <LinearLayout
      android:id="@+id/bit_widget_search"
      android:layout_width="0dp"
      android:layout_height="52dp"
      android:layout_weight="1"
      android:background="@drawable/bit_widget_field"
      android:clickable="true"
      android:contentDescription="@string/bit_widget_search"
      android:focusable="true"
      android:gravity="center_vertical"
      android:orientation="horizontal"
      android:paddingStart="12dp"
      android:paddingEnd="8dp">
      <ImageView
        android:layout_width="24dp"
        android:layout_height="24dp"
        android:importantForAccessibility="no"
        android:src="@drawable/bit_widget_ic_search" />
      <TextView
        android:layout_width="0dp"
        android:layout_height="wrap_content"
        android:layout_marginStart="10dp"
        android:layout_weight="1"
        android:ellipsize="end"
        android:importantForAccessibility="no"
        android:maxLines="1"
        android:text="@string/bit_widget_hint"
        android:textColor="${N.muted}"
        android:textSize="16sp" />
    </LinearLayout>
${button('bit_widget_voice', 'bit_widget_ic_mic', 'bit_widget_voice', 24)}
${button('bit_widget_private', 'bit_widget_ic_private', 'bit_widget_private', 32)}
  </LinearLayout>
</FrameLayout>`),
  'xml/bit_widget_info.xml': xml(`<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android" xmlns:tools="http://schemas.android.com/tools"
  android:description="@string/bit_widget_about"
  android:initialLayout="@layout/bit_widget"
  android:minWidth="250dp"
  android:minHeight="50dp"
  android:minResizeWidth="180dp"
  android:previewImage="@mipmap/ic_launcher"
  android:previewLayout="@layout/bit_widget"
  android:resizeMode="horizontal"
  android:targetCellWidth="4"
  android:targetCellHeight="1"
  android:updatePeriodMillis="0"
  android:widgetCategory="home_screen"
  tools:targetApi="31" />`),
  'values/bit_widget.xml': xml(`<resources>
  <string name="bit_widget_hint">Search or type an address</string>
  <string name="bit_widget_search">Search in Bit Browser</string>
  <string name="bit_widget_voice">Voice search</string>
  <string name="bit_widget_private">New private tab</string>
  <string name="bit_widget_about">Search, speak, or open a private tab</string>
</resources>`),
}

/** Everything the widget needs in the app's res folder. */
function writeWidget(projectRoot, res) {
  const put = (name, data) => {
    const to = path.join(res, name)
    fs.mkdirSync(path.dirname(to), { recursive: true })
    fs.writeFileSync(to, data)
  }
  for (const [name, text] of Object.entries(files)) put(name, text)
  for (const [name, icon] of Object.entries(ICONS)) {
    for (const [density, x] of Object.entries(DENSITIES)) put(`drawable-${density}/${name}.png`, fs.readFileSync(path.join(projectRoot, 'assets/pixel', `${icon}_${x}.png`)))
  }
}

/** Adds the widget to a parsed AndroidManifest (once). */
function addReceiver(manifest) {
  const app = manifest.application[0]
  app.receiver = (app.receiver || []).filter((r) => r.$['android:name'] !== PROVIDER)
  app.receiver.push({
    // Android itself sends the updates; nobody else has to reach it.
    $: { 'android:name': PROVIDER, 'android:exported': 'false', 'android:label': 'Bit Browser search' },
    'intent-filter': [{ action: [{ $: { 'android:name': 'android.appwidget.action.APPWIDGET_UPDATE' } }] }],
    'meta-data': [{ $: { 'android:name': 'android.appwidget.provider', 'android:resource': '@xml/bit_widget_info' } }],
  })
}

module.exports = function withWidget(config) {
  config = withAndroidManifest(config, (cfg) => {
    addReceiver(cfg.modResults.manifest)
    return cfg
  })
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      writeWidget(cfg.modRequest.projectRoot, path.join(cfg.modRequest.platformProjectRoot, 'app/src/main/res'))
      return cfg
    },
  ])
}
module.exports.writeWidget = writeWidget
module.exports.addReceiver = addReceiver
