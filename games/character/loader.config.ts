import { LoaderConfig } from 'core/loader/LoaderConfig';

// The character gym's loading screen (core/loader/HtmlLoader, as the other games): the gym's sky blue down to its
// green floor, a bright cyan bar in a recessed dark track, white Pong pieces with a soft shadow.
const loaderConfig: LoaderConfig = {
    backgroundColor: 'radial-gradient(circle at 50% 35%, #dff1fb 0%, #a9cce0 45%, #6f9a80 100%)',
    accentColor: '#ffffff',
    accentShadow: '0 3px 0 rgba(30, 60, 50, 0.35)',
    bar: {
        width: '320px',
        height: '30px',
        fillColor: 'linear-gradient(180deg, #b8f4ff 0%, #4fd2f5 50%, #1f9fd6 100%)',
        fillShadow: 'inset 0 3px 0 rgba(255, 255, 255, 0.55), inset 0 -3px 0 rgba(10, 70, 120, 0.35)',
        fillRadius: '999px',
        backgroundColor: 'rgba(20, 50, 45, 0.45)',
        borderColor: '#ffffff',
        borderWidth: '3px',
        borderRadius: '999px',
        shadow: '0 4px 0 rgba(30, 60, 50, 0.35), inset 0 3px 6px rgba(0, 30, 20, 0.35)',
    },
    fadeDuration: 400,
};

export default loaderConfig;
