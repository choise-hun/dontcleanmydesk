import { useReduceMotion } from '@/features/settings/reduceMotion';

export function useStackAnimation(): 'none' | 'fade' {
  return useReduceMotion() ? 'none' : 'fade';
}
