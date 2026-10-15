import React, { useEffect } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { nextFromSaved, upcomingPlans } from '../widgets/nextPlanCore';

const NEXT_PLANS_KEY = 'widget:nextPlans';

/** Keeps the home-screen widget in step with your plans (Android only; no-op elsewhere). */
export function useNextPlanWidget(plans: any[], uid: string) {
  const list = uid ? upcomingPlans(plans, uid) : [];
  const key = JSON.stringify(list);
  useEffect(() => {
    if (Platform.OS !== 'android' || !uid) return;
    (async () => {
      try {
        await AsyncStorage.setItem(NEXT_PLANS_KEY, key);
        // Loaded lazily so iOS/web and older builds never touch the native module.
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { requestWidgetUpdate } = require('react-native-android-widget');
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { NextPlanWidget } = require('../widgets/NextPlanWidget');
        const plan = nextFromSaved(JSON.parse(key));
        await requestWidgetUpdate({ widgetName: 'NextPlan', renderWidget: () => React.createElement(NextPlanWidget, { plan }) });
      } catch {
        // No widget library in this build (or no widget on the home screen): nothing to do.
      }
    })();
  }, [key, uid]);
}
