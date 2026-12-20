import React, { createContext, useContext, useState } from 'react';

const InsetContext = createContext({ workout: 0, roam: 0 });
const SetWorkoutContext = createContext<(height: number) => void>(() => undefined);
const SetRoamContext = createContext<(height: number) => void>(() => undefined);

/** The measured mini-player heights let content scroll fully above their controls. */
export function WorkoutOverlayProvider({ children }: { children: React.ReactNode }) {
  const [workout, setWorkout] = useState(0);
  const [roam, setRoam] = useState(0);
  return (
    <SetWorkoutContext.Provider value={setWorkout}>
      <SetRoamContext.Provider value={setRoam}>
        <InsetContext.Provider value={{ workout, roam }}>{children}</InsetContext.Provider>
      </SetRoamContext.Provider>
    </SetWorkoutContext.Provider>
  );
}

/** Height of the workout player alone (the Roam bar sits on top of it). */
export const useWorkoutOverlayInset = () => useContext(InsetContext).workout;
/** Everything floating above the dock: what content and toasts must clear. */
export const useOverlayInset = () => {
  const { workout, roam } = useContext(InsetContext);
  return workout + roam;
};
export const useSetWorkoutOverlayInset = () => useContext(SetWorkoutContext);
export const useSetRoamOverlayInset = () => useContext(SetRoamContext);
