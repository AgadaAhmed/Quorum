import React from 'react';
import type { WidgetTaskHandlerProps } from 'react-native-android-widget';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NextPlanWidget } from './NextPlanWidget';
import { nextFromSaved, type NextPlan } from './nextPlanCore';

/** Where the app keeps your next few plans for the widget. */
export const NEXT_PLANS_KEY = 'widget:nextPlans';

async function saved(): Promise<NextPlan[] | null> {
  try {
    const raw = await AsyncStorage.getItem(NEXT_PLANS_KEY);
    return raw ? (JSON.parse(raw) as NextPlan[]) : null;
  } catch {
    return null;
  }
}

/** Runs headless every 30 min (and when added/resized): redraws from what the app last saved. */
export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  switch (props.widgetAction) {
    case 'WIDGET_ADDED':
    case 'WIDGET_UPDATE':
    case 'WIDGET_RESIZED':
      props.renderWidget(<NextPlanWidget plan={nextFromSaved(await saved())} />);
      break;
    default:
      break;
  }
}
