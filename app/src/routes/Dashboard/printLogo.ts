import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../../auth/AuthGate'
import { supabase } from '../../lib/supabase'
import { readLayout, type PrintLayout } from './printLayout'

export function dataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

// Normalize raster images, preserve transparency and discard source metadata.
export async function prepareLogo(file: File): Promise<Blob> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 ** 2)
    throw new Error('Choose a PNG, JPEG or WebP up to 5 MB.')
  const image = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 960 / image.width, 480 / image.height)
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error()
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => {
      if (blob && blob.size <= 1048576) resolve(blob)
      else reject(new Error('Try a smaller image.'))
    }, 'image/png'))
  } finally {
    image.close()
  }
}

export function usePrintLogo() {
  const { session, profile } = useAuth()
  const saved = readLayout(session?.user.user_metadata)
  const prefix = profile?.vessel_id && session?.user.id ? `${profile.vessel_id}/${session.user.id}/` : ''
  const key = (id: string | null) => ['print-logo', prefix, id]
  const bucket = () => supabase.storage.from('print-logos')
  const query = useQuery({
    queryKey: key(saved.logoId),
    enabled: !!prefix && !!saved.logoId,
    staleTime: Infinity,
    retry: 1,
    queryFn: async () => {
      const { data, error } = await bucket().download(prefix + saved.logoId + '.png')
      if (error) throw error
      return dataUrl(data)
    },
  })

  async function saveLayout(draft: PrintLayout, upload?: Blob) {
    const layout = { ...draft, heading: draft.heading.trim(), title: draft.title.trim(), note: draft.note.trim() }
    if (upload) {
      if (!prefix) throw new Error('No vessel selected')
      layout.logoId = crypto.randomUUID()
      const { error } = await bucket().upload(prefix + layout.logoId + '.png', upload)
      if (error) throw error
    }
    // Commit the reference only after a successful upload. Never put image
    // data in auth metadata, which is also carried in the session token.
    const { error } = await supabase.auth.updateUser({ data: { print_layout: layout } })
    if (error) {
      if (upload) await bucket().remove([prefix + layout.logoId + '.png'])
      throw error
    }
    if (prefix && saved.logoId && saved.logoId !== layout.logoId)
      await bucket().remove([prefix + saved.logoId + '.png'])
    return layout
  }
  return { saved, query, saveLayout }
}
