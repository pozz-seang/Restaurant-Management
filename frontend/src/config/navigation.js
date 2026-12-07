import {
  Home,
  UtensilsCrossed,
  MapPin,
  Calendar,
  Clock,
  User,
} from 'lucide-react';

/**
 * Single shared navigation configuration consumed by both the desktop/landscape header
 * and the mobile bottom bar so labels, icons, routes, and active states always match.
 */
export function getCustomerNavItems(user) {
  const isCustomer = user?.role === 'CUSTOMER';
  const accountLabel = isCustomer ? user.fullName?.split(' ')[0] || 'Account' : 'Sign In';

  return [
    {
      id: 'home',
      label: 'Home',
      mobileLabel: 'Home',
      to: '/',
      icon: Home,
      showInDesktop: true,
      showInBottomBar: true,
      match: (pathname) => pathname === '/' || pathname === '/home',
    },
    {
      id: 'menu',
      label: 'Menu',
      mobileLabel: 'Menu',
      to: '/menu',
      icon: UtensilsCrossed,
      showInDesktop: true,
      showInBottomBar: true,
      match: (pathname) => pathname.startsWith('/menu'),
    },
    {
      id: 'reserve',
      label: 'Live Table Map',
      mobileLabel: 'Reserve',
      to: '/reserve',
      icon: MapPin,
      showInDesktop: true,
      showInBottomBar: true,
      match: (pathname) => pathname.startsWith('/reserve'),
    },
    // {
    //   id: 'book-modal',
    //   label: 'Book Table',
    //   mobileLabel: 'Book',
    //   action: 'OPEN_BOOKING_MODAL',
    //   icon: Calendar,
    //   showInDesktop: true,
    //   showInBottomBar: false,
    //   match: () => false,
    // },
    {
      id: 'orders',
      label: 'Orders',
      mobileLabel: 'Orders',
      to: '/track',
      icon: Clock,
      showInDesktop: true,
      showInBottomBar: true,
      match: (pathname) => pathname.startsWith('/track'),
    },
    {
      id: 'account',
      label: accountLabel,
      mobileLabel: isCustomer ? 'Account' : 'Sign In',
      to: '/account',
      icon: User,
      showInDesktop: true,
      showInBottomBar: false, // Rendered cleanly next to theme toggle in mobile header to keep bottom bar uncramped (5 slots)
      match: (pathname) => pathname.startsWith('/account'),
    },
  ];
}
