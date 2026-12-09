import { render, screen } from '@testing-library/react-native';
import React from 'react';

import { PropsButton } from '../ui/PropsButton';

jest.mock('@/src/hooks/useThemeColors', () => ({ useThemeColors: () => ({ accent: '#0a0', mutedText: '#888', text: '#111' }) }));

it('says "1 Prop" for one, "Props" for none and for more', () => {
  const { rerender } = render(<PropsButton given={false} count={0} onPress={jest.fn()} />);
  expect(screen.getByText('Props')).toBeOnTheScreen();
  rerender(<PropsButton given count={1} onPress={jest.fn()} />);
  expect(screen.getByText('1 Prop')).toBeOnTheScreen();
  rerender(<PropsButton given count={3} onPress={jest.fn()} />);
  expect(screen.getByText('3 Props')).toBeOnTheScreen();
});
