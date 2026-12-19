import Link from 'next/link';

export default function NotFound() {
  return <div className="page"><h1 className="page-head">Page not found</h1><p className="notice">This page doesn’t exist, or the season hasn’t been set up yet. <Link className="more" href="/">Go to the main menu</Link></p></div>;
}
