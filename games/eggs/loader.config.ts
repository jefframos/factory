import { LoaderConfig } from 'core/loader/LoaderConfig';

// Eggs' loading screen (core/loader/HtmlLoader, as the other games): the game's sky blue down to a meadow green, a
// glossy golden egg-yolk bar in a recessed dark track, white Pong pieces with a soft shadow.
const loaderConfig: LoaderConfig = {
    backgroundColor: 'radial-gradient(circle at 50% 35%, #bfeaff 0%, #8fd0ff 45%, #5fbf6a 100%)',
    accentColor: '#ffffff',
    accentShadow: '0 3px 0 rgba(20, 70, 40, 0.35)',
    bar: {
        width: '320px',
        height: '30px',
        fillColor: 'linear-gradient(180deg, #fff1a0 0%, #ffd23f 50%, #ff9f0a 100%)',
        fillShadow: 'inset 0 3px 0 rgba(255, 255, 255, 0.55), inset 0 -3px 0 rgba(200, 90, 0, 0.35)',
        fillRadius: '999px',
        backgroundColor: 'rgba(16, 60, 40, 0.45)',
        borderColor: '#ffffff',
        borderWidth: '3px',
        borderRadius: '999px',
        shadow: '0 4px 0 rgba(20, 70, 40, 0.35), inset 0 3px 6px rgba(0, 30, 10, 0.35)',
    },
    fadeDuration: 400,
};

export default loaderConfig;
