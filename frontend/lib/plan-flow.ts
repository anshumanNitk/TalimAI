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
