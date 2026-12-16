import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';

const mockReport = jest.fn();
jest.mock('@/src/lib/api/posts', () => ({ reportFiloAnswer: (...a: unknown[]) => mockReport(...a) }));
jest.mock('@/src/providers/ThemeProvider', () => ({ useTheme: () => ({ theme: 'dark' }) }));

import { ReportAnswer } from '../ReportAnswer';

it('asks why, keeps the choices after a failure, then thanks', async () => {
  mockReport.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
  render(<ReportAnswer text="Eat nothing for a week." />);
  expect(screen.queryByTestId('report-answer-unsafe')).not.toBeOnTheScreen();
  fireEvent.press(screen.getByTestId('report-answer'));
  fireEvent.press(screen.getByTestId('report-answer-unsafe'));
  expect(await screen.findByText(/Couldn’t send it/)).toBeOnTheScreen();
  fireEvent.press(screen.getByTestId('report-answer-unsafe'));
  await waitFor(() => expect(screen.getByText(/We’ll look at this answer/)).toBeOnTheScreen());
  expect(mockReport).toHaveBeenLastCalledWith('Eat nothing for a week.', 'unsafe');
});
