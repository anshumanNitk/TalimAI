import type { CurriculumResponse } from './api'

/** Accept only the complete curriculum belonging to the plan just created. */
export function isGeneratedCurriculum(
  view: CurriculumResponse | undefined,
  expectedId: string,
  expectedModules: number,
): view is CurriculumResponse {
  return view?.curriculum?.id === expectedId &&
    Array.isArray(view.modules) && view.modules.length === expectedModules && expectedModules > 0
}

/** Retry one transient failure without requiring another learner action. */
export async function retryOnce<T>(
  operation: () => Promise<T>,
  wait: () => Promise<void> = () => new Promise((resolve) => setTimeout(resolve, 600)),
): Promise<T> {
  try {
    return await operation()
  } catch {
    await wait()
    return operation()
  }
}
