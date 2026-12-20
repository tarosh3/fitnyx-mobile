import { Ticket } from 'lucide-react-native';
import React from 'react';

import { CodeGate } from '@/src/features/invite/CodeGate';

export default function InviteScreen() {
  return (
    <CodeGate
      icon={Ticket}
      title="FitNyx is invite-only"
      text="Enter your invite code to get started. Don’t have one? Ask the person who invited you."
      submitLabel="Enter FitNyx"
    />
  );
}
