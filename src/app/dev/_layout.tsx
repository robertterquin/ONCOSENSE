import { Redirect, Stack } from 'expo-router';

/** Blocks every `/dev/*` route from mounting or running queries in production builds. */
export default function DevLayout() {
  if (!__DEV__) return <Redirect href="/" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}
