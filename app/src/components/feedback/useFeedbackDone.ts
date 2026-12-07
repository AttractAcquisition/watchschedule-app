// Has this user already left feedback? RLS lets a user read only their own row.
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../auth/AuthGate'

export const feedbackKey = (userId: string | undefined) => ['app_feedback', userId] as const

export function useFeedbackDone() {
  const userId = useAuth().session?.user.id
  return useQuery({
    queryKey: feedbackKey(userId),
    enabled: !!userId,
    queryFn: async () => {
      const { count, error } = await supabase
        .from('app_feedback').select('id', { count: 'exact', head: true }).eq('user_id', userId!)
      if (error) throw error
      return (count ?? 0) > 0
    },
    staleTime: Infinity,
  })
}
