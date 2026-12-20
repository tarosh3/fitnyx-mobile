// User preferences, kept on the phone; a copy of the ones below goes to the server (backup.ts).

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

const KEYS = {
  weightUnit: 'fitnyx:unit:weight',
  heightUnit: 'fitnyx:unit:height',
  language: 'fitnyx:language',
  videoDownloads: 'fitnyx:downloads:videos',
  healthSync: 'fitnyx:health:sync',
} as const;

/** Copied to the server. Not health sync or downloads: those belong to this phone. */
export const BACKUP_PREF_KEYS: readonly string[] = [KEYS.weightUnit, KEYS.heightUnit, KEYS.language];

export type WeightUnit = 'kg' | 'lbs';
export type HeightUnit = 'cm' | 'ft';
export type Language = 'en' | 'hi' | 'hi_en';

const DEFAULTS = {
  weightUnit: 'kg' as WeightUnit,
  heightUnit: 'cm' as HeightUnit,
  language: 'en' as Language,
};

export async function getWeightUnit(): Promise<WeightUnit> {
  const v = (await AsyncStorage.getItem(KEYS.weightUnit)) as WeightUnit | null;
  return v ?? DEFAULTS.weightUnit;
}

export async function setWeightUnit(unit: WeightUnit): Promise<void> {
  await AsyncStorage.setItem(KEYS.weightUnit, unit);
}

export async function getHeightUnit(): Promise<HeightUnit> {
  const v = (await AsyncStorage.getItem(KEYS.heightUnit)) as HeightUnit | null;
  return v ?? DEFAULTS.heightUnit;
}

export async function setHeightUnit(unit: HeightUnit): Promise<void> {
  await AsyncStorage.setItem(KEYS.heightUnit, unit);
}

export async function getLanguage(): Promise<Language> {
  const v = (await AsyncStorage.getItem(KEYS.language)) as Language | null;
  return v ?? DEFAULTS.language;
}

export async function setLanguage(lang: Language): Promise<void> {
  await AsyncStorage.setItem(KEYS.language, lang);
}

/** Whether to auto-download workout videos for offline use (Wi-Fi only). Default on. */
export async function getVideoDownloads(): Promise<boolean> {
  const v = await AsyncStorage.getItem(KEYS.videoDownloads);
  return v == null ? true : v === '1';
}

export async function setVideoDownloads(on: boolean): Promise<void> {
  await AsyncStorage.setItem(KEYS.videoDownloads, on ? '1' : '0');
}

/** Whether to mirror workouts/Roams/weight to Apple Health / Health Connect. Default off (opt-in, needs permission). */
export async function getHealthSync(): Promise<boolean> {
  return (await AsyncStorage.getItem(KEYS.healthSync)) === '1';
}

export async function setHealthSync(on: boolean): Promise<void> {
  await AsyncStorage.setItem(KEYS.healthSync, on ? '1' : '0');
}

// ----- hooks -----

export function useWeightUnit() {
  const [unit, setUnitState] = useState<WeightUnit>(DEFAULTS.weightUnit);

  useEffect(() => {
    getWeightUnit().then(setUnitState);
  }, []);

  const update = useCallback(async (next: WeightUnit) => {
    setUnitState(next);
    await setWeightUnit(next);
  }, []);

  return [unit, update] as const;
}

export function useHeightUnit() {
  const [unit, setUnitState] = useState<HeightUnit>(DEFAULTS.heightUnit);

  useEffect(() => {
    getHeightUnit().then(setUnitState);
  }, []);

  const update = useCallback(async (next: HeightUnit) => {
    setUnitState(next);
    await setHeightUnit(next);
  }, []);

  return [unit, update] as const;
}

export function useLanguage() {
  const [lang, setLangState] = useState<Language>(DEFAULTS.language);

  useEffect(() => {
    getLanguage().then(setLangState);
  }, []);

  const update = useCallback(async (next: Language) => {
    setLangState(next);
    await setLanguage(next);
  }, []);

  return [lang, update] as const;
}

export function useVideoDownloads() {
  const [on, setOnState] = useState(true);

  useEffect(() => {
    getVideoDownloads().then(setOnState);
  }, []);

  const update = useCallback(async (next: boolean) => {
    setOnState(next);
    await setVideoDownloads(next);
  }, []);

  return [on, update] as const;
}

export function useHealthSync() {
  const [on, setOnState] = useState(false);

  useEffect(() => {
    getHealthSync().then(setOnState);
  }, []);

  const update = useCallback(async (next: boolean) => {
    setOnState(next);
    await setHealthSync(next);
  }, []);

  return [on, update] as const;
}

// ----- conversion helpers -----

export function kgToLbs(kg: number): number {
  return kg * 2.20462;
}
export function lbsToKg(lbs: number): number {
  return lbs / 2.20462;
}
export function cmToFt(cm: number): { ft: number; in: number } {
  const totalIn = cm / 2.54;
  const ft = Math.floor(totalIn / 12);
  const inches = Math.round(totalIn % 12);
  return { ft, in: inches };
}
export function ftInToCm(ft: number, inches: number): number {
  return (ft * 12 + inches) * 2.54;
}

export function formatWeight(kg: number | null | undefined, unit: WeightUnit, digits = 1): string {
  if (kg == null) return '—';
  const value = unit === 'kg' ? kg : kgToLbs(kg);
  return `${value.toFixed(digits)} ${unit}`;
}

export function formatHeight(cm: number | null | undefined, unit: HeightUnit): string {
  if (cm == null) return '—';
  if (unit === 'cm') return `${Math.round(cm)} cm`;
  const { ft, in: inches } = cmToFt(cm);
  return `${ft}′ ${inches}″`;
}
