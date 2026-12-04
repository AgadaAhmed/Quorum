import React from 'react';
import { render } from '@testing-library/react-native';
import { Image } from 'expo-image';
import PlanCover from '../../components/PlanCover';

const GIF = 'https://x/cover.gif';
const STILL = 'https://x/cover.jpg';

function imageProps(ui: React.ReactElement) {
  const { UNSAFE_getByType } = render(ui);
  const img = UNSAFE_getByType(Image);
  const src = Array.isArray(img.props.source) ? img.props.source[0] : img.props.source;
  return { uri: src.uri, autoplay: img.props.autoplay };
}

describe('PlanCover GIF title cards', () => {
  it('animates the GIF on list cards (Home / Discover)', () => {
    expect(imageProps(<PlanCover seed="p1" coverGifUrl={GIF} coverStillUrl={STILL} variant="card" />)).toEqual({
      uri: GIF,
      autoplay: true,
    });
  });

  it('animates the GIF on the plan hero', () => {
    expect(imageProps(<PlanCover seed="p1" coverGifUrl={GIF} coverStillUrl={STILL} variant="hero" />)).toEqual({
      uri: GIF,
      autoplay: true,
    });
  });

  it('keeps tiny thumbnails on the still frame', () => {
    expect(imageProps(<PlanCover seed="p1" coverGifUrl={GIF} coverStillUrl={STILL} variant="thumb" />)).toEqual({
      uri: STILL,
      autoplay: false,
    });
  });

  it('shows an uploaded photo cover as-is', () => {
    expect(imageProps(<PlanCover seed="p1" coverImageUrl={STILL} variant="card" />)).toEqual({
      uri: STILL,
      autoplay: false,
    });
  });
});
