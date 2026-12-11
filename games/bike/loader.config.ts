import { LoaderConfig } from 'core/loader/LoaderConfig';

// Bike Up's loading screen (core/loader/HtmlLoader, as the other games): a day sky up into space, an orange bar.
const loaderConfig: LoaderConfig = {
    backgroundColor: 'linear-gradient(180deg, #0b1030 0%, #2a4a9a 40%, #7cc6ff 80%, #8cc56f 100%)',
    accentColor: '#ffffff',
    accentShadow: '0 3px 0 rgba(10, 20, 60, 0.4)',
    bar: {
        width: '320px',
        height: '30px',
        fillColor: 'linear-gradient(180deg, #ffd08a 0%, #ff8a3d 55%, #e8521a 100%)',
        fillShadow: 'inset 0 3px 0 rgba(255, 255, 255, 0.5), inset 0 -3px 0 rgba(150, 40, 0, 0.35)',
        fillRadius: '999px',
        backgroundColor: 'rgba(10, 20, 60, 0.45)',
        borderColor: '#ffffff',
        borderWidth: '3px',
        borderRadius: '999px',
        shadow: '0 4px 0 rgba(10, 20, 60, 0.35), inset 0 3px 6px rgba(0, 0, 30, 0.35)',
    },
    fadeDuration: 400,
};

export default loaderConfig;
