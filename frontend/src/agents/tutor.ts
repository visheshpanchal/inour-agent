import { GraduationCap } from 'lucide-react'
import { defineAgent } from '@/core/defineAgent'

/** Text only for now: the backend tutor accepts no attachments yet. */
export const tutorAgent = defineAgent({
  id: 'tutor',
  name: 'Tutor',
  description: 'Explains step by step and checks your understanding',
  icon: GraduationCap,
  endpoint: '/chat',
  input: {
    placeholder: 'Ask your tutor anything…',
    emptyTitle: 'What do you want to learn today?',
    suggestions: [
      'Explain recursion like I am 12',
      'Quiz me on photosynthesis',
      'Help me understand derivatives',
      'What is the difference between TCP and UDP?',
    ],
  },
})
