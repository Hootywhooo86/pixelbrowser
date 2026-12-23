// Reading list: pages saved for later. Opens the offline copy in reader mode
// when this device has it, otherwise the page itself.

import { useState } from 'react'
import { FlatList, Alert } from 'react-native'
import { useReadingList, savedArticle, markRead, removeFromList } from './readlater'
import ReaderView from './ReaderView'
import { FullPage, ListRow, Empty, f } from './ScreenFrame'
import PixelIcon from './PixelIcon'
import { hostOf } from './pixel/SiteIcon'

export default function ReadingListScreen({ visible, onClose, onOpen }) {
  const items = useReadingList()
  const [reading, setReading] = useState(null) // { id, article }
  const unread = items.filter((i) => !i.readAt).length

  const open = async (item) => {
    const article = item.hasArticle ? await savedArticle(item.id) : null
    if (article) setReading({ id: item.id, article })
    else {
      markRead(item.id)
      onOpen?.(item.url)
    }
  }

  return (
    <FullPage visible={visible} onClose={onClose} title={unread ? `Reading list (${unread})` : 'Reading list'}>
      <FlatList
        data={items}
        keyExtractor={(i) => i.id}
        contentContainerStyle={f.list}
        renderItem={({ item: i }) => (
          <ListRow
            picture={<PixelIcon name={i.readAt ? 'check' : 'readinglist'} size={32} />}
            title={i.title}
            lines={2}
            sub={[i.siteName || hostOf(i.url), i.hasArticle ? 'saved offline' : null].filter(Boolean).join(' · ')}
            dim={!!i.readAt}
            label={`${i.title}${i.readAt ? ', read' : ''}`}
            onPress={() => open(i)}
            actions={[
              { icon: i.readAt ? 'undo' : 'check', label: i.readAt ? 'Mark unread' : 'Mark read', onPress: () => markRead(i.id, !i.readAt) },
              { icon: 'trash', label: 'Remove from reading list', onPress: () => Alert.alert('Remove from reading list?', i.title, [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => removeFromList(i.id) }]) },
            ]}
          />
        )}
        ListEmptyComponent={<Empty title="Nothing saved yet">On an article, use Menu, then Read later, to keep it here, even offline.</Empty>}
      />
      <ReaderView
        visible={!!reading}
        article={reading?.article}
        onClose={() => {
          if (reading) markRead(reading.id)
          setReading(null)
        }}
        onOpen={(url) => {
          setReading(null)
          onOpen?.(url)
        }}
      />
    </FullPage>
  )
}
