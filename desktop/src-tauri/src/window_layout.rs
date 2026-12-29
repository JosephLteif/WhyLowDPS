use tauri::{Manager, Monitor, PhysicalPosition, PhysicalSize, WebviewWindow};
use tauri_plugin_window_state::{AppHandleExt, StateFlags, WindowExt};

/// Share of the usable screen the window takes up on first launch.
const SCREEN_SHARE: f64 = 0.8;
/// Smallest and largest first-launch size, in logical pixels.
const SMALLEST: (f64, f64) = (1280.0, 720.0);
const LARGEST: (f64, f64) = (1920.0, 1200.0);

/// Visibility is left out so that quitting from the tray does not count as closing a
/// hidden window.
const REMEMBERED: StateFlags = StateFlags::SIZE
    .union(StateFlags::POSITION)
    .union(StateFlags::MAXIMIZED);

/// Remembers where the main window was. `show_main_window` restores it.
pub(crate) fn remember_main_window<R: tauri::Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri_plugin_window_state::Builder::default()
        .with_state_flags(REMEMBERED)
        .with_filter(|label| label == "main")
        .skip_initial_state("main")
        .build()
}

/// Shows the window where it was last time. On first launch, or when the screen is now too
/// small for the last size, it is fitted to the screen instead.
pub(crate) fn show_main_window(window: &WebviewWindow) {
    // On Windows a new frameless window still counts a title bar until its frame is
    // recalculated. Sizing it before that makes it taller on every launch.
    let _ = window.set_decorations(true);
    let _ = window.set_decorations(false);

    let _ = window.restore_state(REMEMBERED);
    if !has_saved_layout(window) || is_larger_than_screen(window) {
        fit_to_screen(window);
    }
    let _ = window.show();
}

fn has_saved_layout(window: &WebviewWindow) -> bool {
    let app = window.app_handle();
    app.path()
        .app_config_dir()
        .is_ok_and(|dir| dir.join(app.filename()).exists())
}

fn is_larger_than_screen(window: &WebviewWindow) -> bool {
    // A maximized window reaches slightly past the screen edges.
    if window.is_maximized().unwrap_or(false) {
        return false;
    }
    match (window.inner_size(), screen(window)) {
        (Ok(size), Some(monitor)) => {
            let area = monitor.work_area().size;
            size.width > area.width || size.height > area.height
        }
        _ => false,
    }
}

fn screen(window: &WebviewWindow) -> Option<Monitor> {
    window
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| window.primary_monitor().ok().flatten())
}

fn fit_to_screen(window: &WebviewWindow) {
    let Some(monitor) = screen(window) else {
        return;
    };
    let area = monitor.work_area();
    let (position, size) = first_launch_bounds(area.position, area.size, monitor.scale_factor());
    let _ = window.set_size(size);
    let _ = window.set_position(position);
}

/// Works in physical pixels, like the monitor's work area (the screen without the taskbar).
fn first_launch_bounds(
    area_position: PhysicalPosition<i32>,
    area_size: PhysicalSize<u32>,
    scale_factor: f64,
) -> (PhysicalPosition<i32>, PhysicalSize<u32>) {
    let fit = |available: u32, smallest: f64, largest: f64| {
        let wanted = (f64::from(available) * SCREEN_SHARE)
            .clamp(smallest * scale_factor, largest * scale_factor);
        (wanted.round() as u32).min(available)
    };
    let size = PhysicalSize::new(
        fit(area_size.width, SMALLEST.0, LARGEST.0),
        fit(area_size.height, SMALLEST.1, LARGEST.1),
    );
    let position = PhysicalPosition::new(
        area_position.x + ((area_size.width - size.width) / 2) as i32,
        area_position.y + ((area_size.height - size.height) / 2) as i32,
    );
    (position, size)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn bounds(x: i32, y: i32, width: u32, height: u32, scale: f64) -> (i32, i32, u32, u32) {
        let (position, size) = first_launch_bounds(
            PhysicalPosition::new(x, y),
            PhysicalSize::new(width, height),
            scale,
        );
        (position.x, position.y, size.width, size.height)
    }

    #[test]
    fn first_launch_takes_most_of_a_common_screen_and_is_centered() {
        assert_eq!(bounds(0, 0, 1920, 1040, 1.0), (192, 104, 1536, 832));
    }

    #[test]
    fn first_launch_stops_growing_on_large_unscaled_screens() {
        assert_eq!(bounds(0, 0, 3840, 2120, 1.0), (960, 460, 1920, 1200));
    }

    #[test]
    fn first_launch_accounts_for_display_scaling() {
        assert_eq!(bounds(0, 0, 3840, 2088, 1.5), (480, 209, 2880, 1670));
    }

    #[test]
    fn first_launch_never_exceeds_a_small_screen() {
        assert_eq!(bounds(0, 0, 1366, 728, 1.0), (43, 4, 1280, 720));
        assert_eq!(bounds(0, 0, 1920, 1008, 2.0), (0, 0, 1920, 1008));
    }

    #[test]
    fn first_launch_stays_on_its_own_monitor() {
        assert_eq!(bounds(-1920, 40, 1920, 1040, 1.0), (-1728, 144, 1536, 832));
    }
}
