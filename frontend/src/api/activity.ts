import type { Activity, HeatmapResponse } from '../types/api'
import { API } from './client'

export async function listActivity(): Promise<Activity[]> {
  const res = await API.get<Activity[]>('/activity/')
  return res.data
}

export async function getHeatmap(): Promise<HeatmapResponse> {
  const res = await API.get<HeatmapResponse>('/activity/heatmap')
  return res.data
}
