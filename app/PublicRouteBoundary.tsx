"use client";
import {usePathname} from 'next/navigation';
import dynamic from 'next/dynamic';
import {HashLoader} from '@/components/ui/hash-loader';
import {ThemeProvider} from 'next-themes';
const OrganizerProviders=dynamic(()=>import('./OrganizerProviders'),{ssr:false,loading:()=><HashLoader fullScreen label="Loading…"/>});
const DashboardProviders=dynamic(()=>import('./DashboardProviders'),{ssr:false,loading:()=><HashLoader fullScreen label="Loading…"/>});
export function PublicRouteBoundary({children}:{children:React.ReactNode}) {
  const pathname=usePathname();
  // Tournament hosts have their own sign-in and never load a cafe's data.
  if (pathname==='/organizer'||pathname?.startsWith('/organizer/')) return <OrganizerProviders>{children}</OrganizerProviders>;
  return (pathname==='/play'||pathname?.startsWith('/play/')) ? <ThemeProvider attribute="class" forcedTheme="dark">{children}</ThemeProvider> : <DashboardProviders>{children}</DashboardProviders>;
}
