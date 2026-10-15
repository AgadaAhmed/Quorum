import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';
import { statusLine, whenLine, type NextPlan } from './nextPlanCore';

const INK = '#0b0b0b';
const PAPER = '#f4f2ec';
const GREY = '#8a877f';
const GREEN = '#1E9E52';

/** Home-screen widget: your next plan, when, and who's in. Tap → the plan (or the app). */
export function NextPlanWidget({ plan, now = Date.now() }: { plan: NextPlan | null; now?: number }) {
  return (
    <FlexWidget
      clickAction={plan ? 'OPEN_URI' : 'OPEN_APP'}
      clickActionData={plan ? { uri: `quorum://plan-detail?id=${plan.id}` } : undefined}
      style={{
        height: 'match_parent', width: 'match_parent', backgroundColor: INK, borderRadius: 16,
        padding: 14, flexDirection: 'column', justifyContent: 'space-between',
      }}
    >
      <TextWidget text="QUORUM · NEXT PLAN" style={{ fontSize: 11, color: GREY, letterSpacing: 0.15 }} />
      <TextWidget text={plan ? plan.title : 'No plans coming up'} maxLines={2} truncate="END"
        style={{ fontSize: 20, color: PAPER, fontWeight: '700' }} />
      <FlexWidget style={{ flexDirection: 'row', justifyContent: 'space-between', width: 'match_parent' }}>
        <TextWidget text={plan ? whenLine(plan.startMs, now) : 'Tap to start one'} style={{ fontSize: 13, color: PAPER }} />
        {plan ? <TextWidget text={statusLine(plan)} style={{ fontSize: 13, color: plan.on ? GREEN : PAPER, fontWeight: '700' }} /> : <TextWidget text="" />}
      </FlexWidget>
    </FlexWidget>
  );
}
