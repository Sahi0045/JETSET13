// CSS imports moved to main.jsx entry point

import { crmPage } from './lib/crm';
import { loadGoogleAds } from './lib/googleAds';
import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { COMING_SOON_SECTIONS, VISA_SERVICES_VISIBLE } from '../../shared/siteSections';
import LoadingSpinner from './Components/LoadingSpinner';
import { LocationProvider } from './Context/LocationContext';
import RouteSeo from './seo/RouteSeo';

// The static boot shell in index.html paints the home hero before any script
// runs. It stays on screen until the first lazy route chunk has actually
// rendered, so a first-time visitor never watches a spinner stand in for
// content that simply has not downloaded yet.
let isBootShellVisible = typeof document !== 'undefined'
  && document.getElementById('boot-shell') !== null;

const dismissBootShell = () => {
  if (!isBootShellVisible) return;
  isBootShellVisible = false;
  document.getElementById('boot-shell')?.remove();
};

// Rendered inside the Suspense boundary below, so this effect runs on the
// commit that un-suspends it — the exact moment the shell has real content to
// hand over to. Idempotent, because StrictMode double-invokes effects in dev.
const BootShellHandoff = () => {
  React.useEffect(dismissBootShell, []);
  return null;
};

// Fallback components
// On first load the boot shell is already on screen, so drawing a second
// full-screen loader over it would only add a flash. Later in-app navigations
// have no shell and still get the spinner.
const LoadingComponent = () => (
  isBootShellVisible ? null : <LoadingSpinner fullScreen={true} text="Preparing your journey..." />
);

const DashboardFallback = () => <LoadingSpinner fullScreen={true} text="Loading Dashboard..." />;

const WelcomeFallback = () => <LoadingSpinner fullScreen={true} text="Welcome to Jetsetters..." />;

const ErrorFallback = () => <LoadingSpinner fullScreen={true} text="Loading Error Page..." />;

// // Dynamic imports with fallbacks
const Dashboard = React.lazy(() =>
  import('./Pages/Dashboard')
    .catch(() => ({ default: DashboardFallback }))
);

const Welcome = React.lazy(() =>
  import('./Pages/Welcome')
    .catch(() => ({ default: WelcomeFallback }))
);

const Error = React.lazy(() =>
  import('./Pages/Error')
    .catch(() => ({ default: ErrorFallback }))
);

// // Cruise fallback components
// const CruiseCardsFallback = () => (
//   <div style={{ padding: '50px', textAlign: 'center' }}>
//     <h1>Cruise Options</h1>
//     <p>Available cruise options will appear here.</p>
//     <a href="/" style={{ display: 'inline-block', marginTop: '20px', padding: '10px 20px', background: '#0066B2', color: 'white', textDecoration: 'none', borderRadius: '4px' }}>
//       Back to Home
//     </a>
//   </div>
// );

// const ItineraryFallback = () => (
//   <div style={{ padding: '50px', textAlign: 'center' }}>
//     <h1>Cruise Itinerary</h1>
//     <p>Detailed itinerary will appear here.</p>
//     <a href="/cruises" style={{ display: 'inline-block', marginTop: '20px', padding: '10px 20px', background: '#0066B2', color: 'white', textDecoration: 'none', borderRadius: '4px' }}>
//       Back to Cruises
//     </a>
//   </div>
// );

// // Import cruise-related pages with error handling
// const CruiseCards = React.lazy(() => 
//   import('./Pages/Common/cruise/cruise-cards')
//     .catch(() => ({ default: CruiseCardsFallback }))
// );

// const Itinerary = React.lazy(() => 
//   import('./Pages/Common/cruise/Itinerary')
//     .catch(() => ({ default: ItineraryFallback }))
// );

// // Additional placeholder components for nav links
// const FlightsFallback = () => (
//   <div style={{ padding: '50px', textAlign: 'center' }}>
//     <h1>Flights</h1>
//     <p>Flight booking options will appear here.</p>
//     <a href="/" style={{ display: 'inline-block', marginTop: '20px', padding: '10px 20px', background: '#0066B2', color: 'white', textDecoration: 'none', borderRadius: '4px' }}>
//       Back to Home
//     </a>
//   </div>
// );

// const PackagesFallback = () => (
//   <div style={{ padding: '50px', textAlign: 'center' }}>
//     <h1>Vacation Packages</h1>
//     <p>Package options will appear here.</p>
//     <a href="/" style={{ display: 'inline-block', marginTop: '20px', padding: '10px 20px', background: '#0066B2', color: 'white', textDecoration: 'none', borderRadius: '4px' }}>
//       Back to Home
//     </a>
//   </div>
// );

// const RentalsFallback = () => (
//   <div style={{ padding: '50px', textAlign: 'center' }}>
//     <h1>Rentals</h1>
//     <p>Car and property rental options will appear here.</p>
//     <a href="/" style={{ display: 'inline-block', marginTop: '20px', padding: '10px 20px', background: '#0066B2', color: 'white', textDecoration: 'none', borderRadius: '4px' }}>
//       Back to Home
//     </a>
//   </div>
// );



// const HotelDetailsFallback = () => (
//   <div style={{ padding: '50px', textAlign: 'center' }}>
//     <h1>Hotel Details</h1>
//     <p>Hotel details will appear here.</p>
//     <a href="/rental" style={{ display: 'inline-block', marginTop: '20px', padding: '10px 20px', background: '#0066B2', color: 'white', textDecoration: 'none', borderRadius: '4px' }}>
//       Back to Rentals
//     </a>
//   </div>
// );

// const Flights = React.lazy(() => Promise.resolve({ default: FlightsFallback }));
// const Packages = React.lazy(() => 
//   import('./Pages/Common/packages/planding')
//     .catch(() => ({ default: PackagesFallback }))
// );




// // Import FlightLanding component
// const FlightLanding = React.lazy(() => 
//   import('./Pages/Common/flights/flightlanding')
//     .catch(() => ({ default: FlightsFallback }))
// );

// // Import FlightSearchPage component
// const FlightSearchPage = React.lazy(() => 
//   import('./Pages/Common/flights/flightsearchpage')
//     .catch(() => ({ default: FlightsFallback }))
// );

// // Add ItineraryPackage and PackageBookingSummary imports
// const ItineraryPackage = React.lazy(() => 
//   import('./Pages/Common/packages/itp')
//     .catch(() => ({ default: () => <div>Loading Itinerary...</div> })));

// const PackageBookingSummary = React.lazy(() => 
//   import('./Pages/Common/packages/PackageBookingSummary')
//     .catch(() => ({ default: () => <div>Loading Package Booking Summary...</div> }))
// );

// // New pages for footer links
// const PrivacyFallback = () => (
//   <div style={{ padding: '50px', textAlign: 'center' }}>
//     <h1>Privacy Policy</h1>
//     <p>Loading Privacy Policy...</p>
//     <a href="/" style={{ display: 'inline-block', marginTop: '20px', padding: '10px 20px', background: '#0066B2', color: 'white', textDecoration: 'none', borderRadius: '4px' }}>
//       Back to Home
//     </a>
//   </div>
// );

// const TermsFallback = () => (
//   <div style={{ padding: '50px', textAlign: 'center' }}>
//     <h1>Terms of Service</h1>
//     <p>Loading Terms of Service...</p>
//     <a href="/" style={{ display: 'inline-block', marginTop: '20px', padding: '10px 20px', background: '#0066B2', color: 'white', textDecoration: 'none', borderRadius: '4px' }}>
//       Back to Home
//     </a>
//   </div>
// );

// const CookiesFallback = () => (
//   <div style={{ padding: '50px', textAlign: 'center' }}>
//     <h1>Cookie Policy</h1>
//     <p>Loading Cookie Policy...</p>
//     <a href="/" style={{ display: 'inline-block', marginTop: '20px', padding: '10px 20px', background: '#0066B2', color: 'white', textDecoration: 'none', borderRadius: '4px' }}>
//       Back to Home
//     </a>
//   </div>
// );

// const CareersFallback = () => (
//   <div style={{ padding: '50px', textAlign: 'center' }}>
//     <h1>Careers</h1>
//     <p>Loading career opportunities...</p>
//     <a href="/" style={{ display: 'inline-block', marginTop: '20px', padding: '10px 20px', background: '#0066B2', color: 'white', textDecoration: 'none', borderRadius: '4px' }}>
//       Back to Home
//     </a>
//   </div>
// );

// // Import new pages with error handling
// const Privacy = React.lazy(() => 
//   import('./Pages/Privacy')
//     .catch(() => ({ default: PrivacyFallback }))
// );

// const Terms = React.lazy(() => 
//   import('./Pages/Terms')
//     .catch(() => ({ default: TermsFallback }))
// );

// const Cookies = React.lazy(() => 
//   import('./Pages/Cookies')
//     .catch(() => ({ default: CookiesFallback }))
// );

// const Careers = React.lazy(() => 
//   import('./Pages/Careers')
//     .catch(() => ({ default: CareersFallback }))
// );

// Import login page component
const LoginFallback = () => <LoadingSpinner fullScreen={true} text="Loading Login..." />;

// Login page import (using Supabase)
const Login = React.lazy(() =>
  import('./Pages/Common/login/SupabaseLogin')
    .catch(() => ({ default: LoginFallback }))
);

const ForgotPassword = React.lazy(() =>
  import('./Pages/Common/login/ForgotPassword')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Forgot Password..." /> }))
);

const ResetPassword = React.lazy(() =>
  import('./Pages/Common/login/ResetPassword')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Reset Password..." /> }))
);

// Signup page fallback
const SignupFallback = () => <LoadingSpinner fullScreen={true} text="Loading Sign Up..." />;

// Signup page import (using Supabase)
const Signup = React.lazy(() =>
  import('./Pages/Common/login/SupabaseSignup')
    .catch(() => ({ default: SignupFallback }))
);

// // Import FlightBookingConfirmation component
// const FlightBookingConfirmation = React.lazy(() => 
//   import('./Pages/Common/flights/FlightBookingConfirmation')
//     .catch(() => ({ default: () => <div>Loading Booking Confirmation...</div> }))
// );

// // Add the imports for FlightPayment and FlightBookingSuccess components
// const FlightPayment = React.lazy(() => 
//   import('./Pages/Common/flights/FlightPayment')
//     .catch(() => ({ default: () => <div>Loading Payment Page...</div> }))
// );

// const FlightBookingSuccess = React.lazy(() => 
//   import('./Pages/Common/flights/FlightBookingSuccess')
//     .catch(() => ({ default: () => <div>Loading Booking Success Page...</div> }))
// );

// // Import FlightCreateOrders component for handling Amadeus API order creation
// const FlightCreateOrders = React.lazy(() => 
//   import('./Pages/Common/flights/FlightCreateOrders')
//     .catch(() => ({ default: () => <div>Processing Your Booking...</div> }))
// );

// Import profiledashboard component
const ProfileDashboard = React.lazy(() =>
  import('./Pages/Common/login/profiledashboard')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Profile..." /> }))
);

// Import CompleteProfile component
const CompleteProfile = React.lazy(() =>
  import('./Pages/Common/login/CompleteProfile')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading..." /> }))
);

// Import mytrips component
const MyTripsPage = React.lazy(() =>
  import('./Pages/Common/login/mytrips')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading My Trips..." /> }))
);

// Import ManageBooking component
const ManageBooking = React.lazy(() =>
  import('./Pages/Common/flights/ManageBooking')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Manage Booking..." /> }))
);

// // Add Booking component import

// Add BookingConfirmation component import
const BookingConfirmation = React.lazy(() =>
  import('./Pages/Common/BookingConfirmation')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Confirmation..." /> }))
);

// Import the actual components
const CruiseCards = React.lazy(() =>
  import('./Pages/Common/cruise/cruise-cards')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Cruises..." /> }))
);

const Itinerary = React.lazy(() =>
  import('./Pages/Common/cruise/Itinerary')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Itinerary..." /> }))
);

const CruiseHomepage = React.lazy(() =>
  import('./Pages/Common/cruise/Homepage')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Cruise Homepage..." /> }))
);

const Flights = React.lazy(() =>
  import('./Pages/Common/flights/FlightSearchRoute')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Flights..." /> }))
);

const FlightLanding = React.lazy(() =>
  import('./Pages/Common/flights/flightlanding')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Flight Landing..." /> }))
);

const FlightSearchPage = React.lazy(() =>
  import('./Pages/Common/flights/FlightSearchRoute')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Searching Flights..." /> }))
);

const FlightBookingConfirmation = React.lazy(() =>
  import('./Pages/Common/flights/FlightBookingConfirmation')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Confirming Booking..." /> }))
);

const FlightCreateOrders = React.lazy(() =>
  import('./Pages/Common/flights/FlightCreateOrders')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Creating Orders..." /> }))
);

const ComingSoon = React.lazy(() =>
  import('./Pages/Common/ComingSoon')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading..." /> }))
);

const unlessComingSoon = (section, page) => (COMING_SOON_SECTIONS[section] ? <ComingSoon section={section} /> : page);

const Packages = React.lazy(() =>
  import('./Pages/Common/packages/planding')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Packages..." /> }))
);

const Hotels = React.lazy(() =>
  import('./Pages/Common/hotels/HotelsLanding')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Hotels..." /> }))
);

const SearchHotels = React.lazy(() =>
  import('./Pages/Common/hotels/SearchHotels')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Hotel Search..." /> }))
);

const HotelDetailsPage = React.lazy(() =>
  import('./Pages/Common/hotels/HotelDetailsPage')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Hotel Details..." /> }))
);

const HotelBookingSummary = React.lazy(() =>
  import('./Pages/Common/hotels/HotelBookingSummary')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Booking Summary..." /> }))
);

const ItineraryPackage = React.lazy(() =>
  import('./Pages/Common/packages/itp')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Itinerary..." /> }))
);

const PackageBookingSummary = React.lazy(() =>
  import('./Pages/Common/packages/PackageBookingSummary')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Package Booking..." /> }))
);

const Cookies = React.lazy(() =>
  import('./Pages/Cookies')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Cookie Policy..." /> }))
);

const Careers = React.lazy(() =>
  import('./Pages/Careers')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Careers..." /> }))
);

// New Footer Pages
const Resources = React.lazy(() =>
  import('./Pages/Resources')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Resources..." /> }))
);

const Destinations = React.lazy(() =>
  import('./Pages/Destinations')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Explore Destinations..." /> }))
);

const TravelBlog = React.lazy(() =>
  import('./Pages/TravelBlog')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Blog..." /> }))
);

const Support = React.lazy(() =>
  import('./Pages/Support')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Support..." /> }))
);

const FAQs = React.lazy(() =>
  import('./Pages/FAQs')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading FAQs..." /> }))
);

const Company = React.lazy(() =>
  import('./Pages/Company')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Company Info..." /> }))
);

const ContactUs = React.lazy(() =>
  import('./Pages/ContactUs')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Contact info..." /> }))
);

const PrivacyPolicy = React.lazy(() =>
  import('./Pages/PrivacyPolicy')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Privacy Policy..." /> }))
);

const TermsConditions = React.lazy(() =>
  import('./Pages/TermsConditions')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Terms..." /> }))
);

// Add Request Page import
const RequestPage = React.lazy(() =>
  import('./Pages/Request/RequestPage')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Requests..." /> }))
);

// Visa & Document Services Pages (from Stitch MCP Project: Customer Visa Application Portal)
const VisaLanding = React.lazy(() =>
  import('./Pages/Common/visa/VisaLanding')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Visa Services..." /> }))
);

const DocumentServices = React.lazy(() =>
  import('./Pages/Common/visa/DocumentServices')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Document Services..." /> }))
);

const VisaPolicies = React.lazy(() =>
  import('./Pages/Common/visa/VisaPolicies')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Policies..." /> }))
);

const VisaApplication = React.lazy(() =>
  import('./Pages/Common/visa/VisaApplication')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Visa Application..." /> }))
);

const VisaApplicationSuccess = React.lazy(() =>
  import('./Pages/Common/visa/VisaApplicationSuccess')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading..." /> }))
);

const VisaApplicationTracker = React.lazy(() =>
  import('./Pages/Common/visa/VisaApplicationTracker')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Tracker..." /> }))
);

const VisaAdminPanel = React.lazy(() =>
  import('./Pages/Common/visa/admin/VisaAdminPanel')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Visa Admin..." /> }))
);

const CustomerStatusDashboard = React.lazy(() =>
  import('./Pages/Common/visa/CustomerStatusDashboard')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Dashboard..." /> }))
);

const VisaAgentSetPassword = React.lazy(() =>
  import('./Pages/Common/visa/VisaAgentSetPassword')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading..." /> }))
);

const ConsultationBooking = React.lazy(() =>
  import('./Pages/Common/visa/ConsultationBooking')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Booking..." /> }))
);

const VideoConsultation = React.lazy(() =>
  import('./Pages/Common/visa/VideoConsultation')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Video Consultation..." /> }))
);

// Add Inquiry Detail Page import
const InquiryDetail = React.lazy(() =>
  import('./Pages/Common/InquiryDetail')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Inquiry..." /> }))
);

// Add Quote Detail Page import
const QuoteDetail = React.lazy(() =>
  import('./Pages/Common/QuoteDetail')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Quote..." /> }))
);

// Payment Pages
const PaymentCallback = React.lazy(() =>
  import('./Pages/Common/PaymentCallback')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Verifying Payment..." /> }))
);

const PaymentSuccess = React.lazy(() =>
  import('./Pages/Common/PaymentSuccess')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Payment Successful..." /> }))
);

const PaymentFailed = React.lazy(() =>
  import('./Pages/Common/PaymentFailed')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Payment Info..." /> }))
);

const PaymentLinkPage = React.lazy(() =>
  import('./Pages/Common/PaymentLinkPage')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Payment..." /> }))
);

const Membership = React.lazy(() =>
  import('./Pages/Common/Membership')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Membership..." /> }))
);

// Add Admin Panel import
const AdminPanel = React.lazy(() =>
  import('./Pages/Admin/AdminPanel')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Admin Panel..." /> }))
);

// Travel agent portal (scoped) + invite set-password
const TravelAgentPortal = React.lazy(() =>
  import('./Pages/Agent/TravelAgentPortal')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Agent Portal..." /> }))
);
const TravelAgentSetPassword = React.lazy(() =>
  import('./Pages/Agent/TravelAgentSetPassword')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading..." /> }))
);
const TravelAgentLogin = React.lazy(() =>
  import('./Pages/Agent/TravelAgentLogin')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading..." /> }))
);

const AdminLogin = React.lazy(() =>
  import('./Pages/Admin/AdminLogin')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Admin Login..." /> }))
);

// The support desk: its own page and its own accounts (role `support`), which
// work bookings and their money and nothing else.
const SupportLogin = React.lazy(() =>
  import('./Pages/Support/SupportLogin')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Support sign-in..." /> }))
);
const SupportQueue = React.lazy(() =>
  import('./Pages/Support/SupportQueue')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Support desk..." /> }))
);
const SupportSetPassword = React.lazy(() =>
  import('./Pages/Support/SupportSetPassword')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Invitation..." /> }))
);

const HotelBookingSuccess = React.lazy(() =>
  import('./Pages/Common/rentals/HotelBookingSuccess')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Hotel Booked..." /> }))
);

const PrivacyControls = React.lazy(() =>
  import('./Pages/Profile/PrivacyControls')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Privacy..." /> }))
);

const NotificationSettings = React.lazy(() =>
  import('./Pages/Profile/NotificationSettings')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Settings..." /> }))
);

const HelpCenter = React.lazy(() =>
  import('./Pages/Common/HelpCenter')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Help..." /> }))
);

// Supabase Auth Components
const SupabaseLogin = React.lazy(() =>
  import('./Pages/Common/login/SupabaseLogin')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Welcome Back..." /> }))
);

const SupabaseSignup = React.lazy(() =>
  import('./Pages/Common/login/SupabaseSignup')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Join Us..." /> }))
);

const SupabaseProfileDashboard = React.lazy(() =>
  import('./Pages/Common/login/SupabaseProfileDashboard')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Loading Profile..." /> }))
);

const SupabaseAuthDebug = React.lazy(() =>
  import('./Pages/SupabaseAuthDebug')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Debugging Auth..." /> }))
);

const SupabaseAuthStatus = React.lazy(() =>
  import('./Components/SupabaseAuthStatus')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Checking Status..." /> }))
);

const AuthCallback = React.lazy(() =>
  import('./Pages/AuthCallback')
    .catch(() => ({ default: () => <LoadingSpinner fullScreen={true} text="Verifying..." /> }))
);

// Import ProtectedRoute
const ProtectedRoute = React.lazy(() =>
  import('./components/ProtectedRoute')
    .catch(() => ({ default: ({ children }) => children }))
);

// The support desk's own gate: any back-office role may open it, and the server
// checks the role again on every call the page makes.
const StaffRoute = React.lazy(() =>
  import('./components/StaffRoute')
    .catch(() => ({ default: ({ children }) => children }))
);

// Reset scroll position to the top on every route change. React Router does not
// do this by default, so navigating from a search form (scrolled down) to a
// results page would otherwise keep the old scroll offset and land the user in
// the footer while results load. Keyed on pathname only, so in-page query-param
// navigation (e.g. the flight results date strip changing ?date=) is preserved.
const ScrollToTop = () => {
  const { pathname } = useLocation();
  React.useEffect(() => {
    window.scrollTo(0, 0);
    crmPage(pathname);
  }, [pathname]);
  return null;
};

const App = () => {
  React.useEffect(() => {
    loadGoogleAds();
  }, []);
  return (
    <React.Suspense fallback={<LoadingComponent />}>
      <LocationProvider>
        <BootShellHandoff />
        <RouteSeo />
        <ScrollToTop />
        <Routes>
          <Route path="/" element={<Welcome />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/profiledashboard" element={<ProfileDashboard />} />
          <Route path="/complete-profile" element={<CompleteProfile />} />
          <Route path="/profile/privacy" element={<PrivacyControls />} />
          <Route path="/profile/notifications" element={<NotificationSettings />} />
          <Route path="/help" element={<HelpCenter />} />

          {/* Supabase Auth Routes */}
          <Route path="/supabase-login" element={<SupabaseLogin />} />
          <Route path="/supabase-signup" element={<SupabaseSignup />} />
          <Route path="/supabase-profile" element={<SupabaseProfileDashboard />} />
          {/*
            A developer page that prints the visitor's live session - access
            token and refresh token - into the DOM, with a "copy" button. It
            was routed unguarded in production, which makes it a ready-made
            way to hand a token to anyone who can get the visitor to open it:
            a support call, a screen share, a screenshot.

            It only ever shows the viewer's OWN session, so it is not a way
            into someone else's account. It is still a page that exists to
            exfiltrate a token, and it has no business on the live site.
          */}
          {import.meta.env.DEV && (
            <Route path="/supabase-auth-debug" element={<SupabaseAuthDebug />} />
          )}
          <Route path="/supabase-auth-status" element={<SupabaseAuthStatus />} />
          <Route path="/auth/callback" element={<AuthCallback />} />

          <Route path="/my-trips" element={<MyTripsPage />} />
          <Route path="/manage-booking/:bookingId" element={<ManageBooking />} />
           <Route path="/manage-booking" element={<ManageBooking />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/booking-confirmation" element={<BookingConfirmation />} />
          <Route path="/cruise" element={unlessComingSoon('cruise', <CruiseHomepage />)} />
          <Route path="/cruises" element={unlessComingSoon('cruise', <CruiseCards />)} />
          <Route path="/itinerary" element={unlessComingSoon('cruise', <Itinerary />)} />
          <Route path="/cruise-booking-summary" element={<Navigate to="/cruises" replace />} />
          <Route path="/cruise-booking-success" element={<Navigate to="/cruises" replace />} />
          <Route path="/flight" element={<Flights />} />
          <Route path="/flights" element={<FlightLanding />} />
          <Route path="/flights/search" element={<FlightSearchPage />} />
          <Route path="/flights/booking/:bookingId" element={<FlightBookingConfirmation />} />
          <Route path="/flights/booking-confirmation" element={<FlightBookingConfirmation />} />
          <Route path="/flight-create-orders" element={<FlightCreateOrders />} />
          <Route path="/packages" element={unlessComingSoon('packages', <Packages />)} />

          {/* Hotels Routes - Primary */}
          <Route path="/hotels" element={unlessComingSoon('hotels', <Hotels />)} />
          <Route path="/hotels/search" element={unlessComingSoon('hotels', <SearchHotels />)} />
          <Route path="/hotels/details" element={unlessComingSoon('hotels', <HotelDetailsPage />)} />
          <Route path="/hotels/booking-summary" element={unlessComingSoon('hotels', <HotelBookingSummary />)} />
          <Route path="/hotel-booking-success" element={unlessComingSoon('hotels', <HotelBookingSuccess />)} />

          {/* Legacy hotel routes - redirect to new system */}
          <Route path="/rental" element={<Navigate to="/hotels" />} />
          <Route path="/rental/booking" element={<Navigate to="/hotels" />} />
          <Route path="/hotel-details" element={<Navigate to="/hotels" />} />
          <Route path="/hotel-search" element={<Navigate to="/hotels/search" />} />
          <Route path="/hotel-search-results" element={<Navigate to="/hotels/search" />} />

          {/* Package Routes */}
          <Route path="/packages/itinerary" element={unlessComingSoon('packages', <ItineraryPackage />)} />
          <Route path="/packages/booking-summary" element={unlessComingSoon('packages', <PackageBookingSummary />)} />

          {/* Visa & Document Services Routes (Stitch MCP: Customer Visa Application Portal).
              Hidden from customers for now (shared/siteSections.js): every
              customer visa page goes home; the agent and admin panels below
              are more specific routes, so they still match. */}
          {VISA_SERVICES_VISIBLE ? (
            <>
              <Route path="/visa" element={<VisaLanding />} />
              <Route path="/visa/documents" element={<DocumentServices />} />
              <Route path="/visa/apply" element={<VisaApplication />} />
              <Route path="/visa/success" element={<VisaApplicationSuccess />} />
              <Route path="/visa/track" element={<VisaApplicationTracker />} />
              <Route path="/visa/status" element={<CustomerStatusDashboard />} />
              <Route path="/visa/booking" element={<ConsultationBooking />} />
              <Route path="/visa/refund-policy" element={<VisaPolicies tab="refund" />} />
              <Route path="/visa/terms" element={<VisaPolicies tab="terms" />} />
              <Route path="/visa/privacy" element={<VisaPolicies tab="privacy" />} />
              <Route path="/visa/consultation/:id" element={<VideoConsultation />} />
            </>
          ) : (
            <Route path="/visa/*" element={<Navigate to="/" replace />} />
          )}
          <Route path="/visa/agent/set-password" element={<VisaAgentSetPassword />} />
          {/* Agents get their own portal URL; it reuses the same (base-path-aware) panel. */}
          <Route path="/visa/agent/*" element={<VisaAdminPanel />} />
          <Route path="/visa/admin/*" element={<VisaAdminPanel />} />

          {/* Footer Pages */}
          <Route path="/privacy" element={<Navigate to="/privacy-policy" replace />} />
          <Route path="/terms" element={<Navigate to="/terms-conditions" replace />} />
          <Route path="/cookies" element={<Cookies />} />
          <Route path="/careers" element={<Careers />} />

          {/* New Footer Pages */}
          <Route path="/resources" element={<Resources />} />
          <Route path="/destinations" element={<Destinations />} />
          <Route path="/travel-blog" element={<TravelBlog />} />
          <Route path="/support" element={<Support />} />
          <Route path="/faqs" element={<FAQs />} />
          <Route path="/company" element={<Company />} />
          <Route path="/contact" element={<ContactUs />} />
          <Route path="/privacy-policy" element={<PrivacyPolicy />} />
          <Route path="/terms-conditions" element={<TermsConditions />} />
          <Route path="/request" element={<RequestPage />} />
          <Route path="/inquiry/:id" element={<InquiryDetail />} />
          <Route path="/quote-detail" element={<QuoteDetail />} />

          {/* Payment Routes */}
          <Route path="/payment/callback" element={<PaymentCallback />} />
          <Route path="/payment/success" element={<PaymentSuccess />} />
          <Route path="/payment/failed" element={<PaymentFailed />} />
          <Route path="/pay/:token" element={<PaymentLinkPage />} />
          <Route path="/membership" element={<Membership />} />
          <Route path="/pricing" element={<Navigate to="/membership" replace />} />

          {/* Admin Routes */}
          <Route path="/admin/login" element={<AdminLogin />} />
          <Route path="/admin/*" element={
            <ProtectedRoute requireAuth={true} requireAdmin={true}>
              <AdminPanel />
            </ProtectedRoute>
          } />

          {/* Support desk — the queue the Slack alarms feed. */}
          <Route path="/desk/login" element={<SupportLogin />} />
          <Route path="/desk/set-password" element={<SupportSetPassword />} />
          <Route path="/desk" element={
            <StaffRoute>
              <SupportQueue />
            </StaffRoute>
          } />

          {/* Travel agent portal — scoped, separate endpoint for sales agents */}
          <Route path="/agent/login" element={<TravelAgentLogin />} />
          <Route path="/agent/set-password" element={<TravelAgentSetPassword />} />
          <Route path="/agent/*" element={<TravelAgentPortal />} />

          {/* Legacy redirects for backward compatibility */}
          <Route path="/blog" element={<Navigate to="/travel-blog" />} />
          <Route path="/faq" element={<Navigate to="/faqs" />} />
          <Route path="/cruise-booking" element={<Navigate to="/cruises" />} />
          <Route path="/reviews" element={<Navigate to="/" />} />
          <Route path="/covid-updates" element={<Navigate to="/" />} />
          <Route path="/special-offers" element={<Navigate to="/" />} />
          <Route path="/destinations/:destination" element={<Navigate to="/cruises" />} />
          <Route path="/secure-booking" element={<Navigate to="/privacy-policy" />} />

          <Route path="*" element={<Error />} />
        </Routes>
      </LocationProvider>
    </React.Suspense>
  );
};

// Export the App component as default
export default App;
