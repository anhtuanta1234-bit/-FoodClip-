import type { FoodToolApi } from '@shared/api'

declare global {
  interface Window {
    foodTool: FoodToolApi
  }
}

export {}
