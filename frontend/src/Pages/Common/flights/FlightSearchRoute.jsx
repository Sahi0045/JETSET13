import React, { useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { useSupabaseAuth } from '../../../contexts/SupabaseAuthContext';
import { useGuestFlightSearch } from '../../../hooks/queries/useGuestFlightSearch';
import LoadingSpinner from '../../../Components/LoadingSpinner';
import FlightSearchPage from './flightsearchpage';
import SearchLoginGate from './SearchLoginGate';
import { searchFromQuery } from './searchQuery';
import { searchAccess } from './searchAccess';

/**
 * /flights/search: results for signed-in visitors only, unless an admin turned
 * guest search on. The results page is not mounted before that is settled, so
 * a signed-out visitor triggers no search and no date-strip pricing.
 */
export default function FlightSearchRoute() {
  const location = useLocation();
  const { user, loading: authLoading } = useSupabaseAuth();
  const askSwitch = !authLoading && !user;
  const guestSearch = useGuestFlightSearch({ enabled: askSwitch });

  const access = searchAccess({
    authLoading,
    user,
    guestSearch: { pending: askSwitch && guestSearch.isPending, enabled: guestSearch.data === true },
  });

  const searchData = useMemo(
    () => location.state?.searchData ?? searchFromQuery(location.search),
    [location.state, location.search],
  );

  if (access === 'allowed') return <FlightSearchPage />;
  if (access === 'login') return <SearchLoginGate searchData={searchData} />;
  return <LoadingSpinner fullScreen={true} text="Loading your search..." />;
}
