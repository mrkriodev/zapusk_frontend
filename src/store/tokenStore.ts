const USER_ID_KEY = "userId"

let fingerprintPromise: Promise<string> | null = null

const createFingerprint = async (): Promise<string> => {
  // Библиотека нужна один раз на устройство — грузим её отдельным чанком (T75)
  const { default: FingerprintJS } = await import("@fingerprintjs/fingerprintjs")
  // monitoring: false — без запроса статистики установки на m1.openfpcdn.io (сторонний домен, вне согласия на cookie)
  const fingerprintAgent = await FingerprintJS.load({ monitoring: false })
  const result = await fingerprintAgent.get()

  localStorage.setItem(USER_ID_KEY, result.visitorId)

  return result.visitorId
}

export const tokenStorage = {
  getToken(): Promise<string> {
    const existingToken = localStorage.getItem(USER_ID_KEY)

    if (existingToken) {
      return Promise.resolve(existingToken)
    }

    fingerprintPromise ??= createFingerprint()

    return fingerprintPromise
  },
}