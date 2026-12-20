import { Hourglass } from 'lucide-react-native';
import React from 'react';

import { CodeGate } from '@/src/features/invite/CodeGate';

export default function AccessExpiredScreen() {
  return (
    <CodeGate
      icon={Hourglass}
      title="Your access has expired"
      text="Your workouts and progress are safe. Enter a new invite code to pick up where you left off."
      submitLabel="Renew access"
    />
  );
}
