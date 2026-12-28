type ThemeName = 'light' | 'dark';

/** The script in app.html picks the first theme, before anything is shown. */
class Theme {
	name = $state<ThemeName>(
		document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
	);

	toggle(): void {
		this.name = this.name === 'dark' ? 'light' : 'dark';
		document.documentElement.dataset.theme = this.name;
		localStorage.setItem('theme', this.name);
	}
}

export const theme = new Theme();
