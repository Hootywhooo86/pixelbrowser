// Voice search opened from the home screen widget: starts listening right away.
import { useEffect, useRef, useState } from 'react'
import { Alert, Text } from 'react-native'
import { BottomSheet, f } from './ScreenFrame'
import { PButton } from './ui'
import { startVoice, stopVoice } from './voice'

export default function VoiceSheet({ onText, onClose }) {
  const [text, setText] = useState('')
  const said = useRef('')
  const over = useRef(false)
  const finish = (fn) => {
    if (over.current) return
    over.current = true
    onClose()
    fn?.()
  }
  const close = () => {
    stopVoice()
    finish()
  }
  useEffect(() => {
    startVoice({
      onResult: (t, final) => {
        said.current = t
        setText(t)
        if (final) finish(() => onText(t))
      },
      onError: (message) => finish(() => Alert.alert('Voice', message)),
      onEnd: () => finish(() => said.current && onText(said.current)),
    })
    return stopVoice
  }, [])
  return (
    <BottomSheet visible title="Listening" icon="search" onClose={close}>
      <Text style={f.rowTitle} accessibilityLiveRegion="polite">{text || 'Say what you want to find.'}</Text>
      <PButton label="Cancel" onPress={close} style={{ alignSelf: 'flex-start' }} />
    </BottomSheet>
  )
}
