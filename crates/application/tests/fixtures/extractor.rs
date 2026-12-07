fn main() {
    let target = std::env::args().last().unwrap();
    if target.contains("hang") {
        std::thread::sleep(std::time::Duration::from_secs(10));
    }
    if target.contains("fail") {
        eprintln!("token=SECRET https://private.example/secret");
        std::process::exit(1);
    }
    let track = r#"{"id":"123","title":"Example","webpage_url":"https://soundcloud.com/a/b","duration":1.2346}"#;
    let track = if target.starts_with("ytsearch") || target.contains("youtube.com") {
        track.replace("https://soundcloud.com/a/b", "https://www.youtube.com/watch?v=test")
    } else if target.contains("vk.com") {
        track.replace("https://soundcloud.com/a/b", "https://vk.com/video-1_2")
    } else { track.into() };
    if target.starts_with("scsearch") || target.starts_with("ytsearch") {
        println!("{{\"entries\":[{track}]}}");
    } else {
        println!("{}", track.replace("}", ",\"url\":\"https://audio.example/temporary\"}"));
    }
}
