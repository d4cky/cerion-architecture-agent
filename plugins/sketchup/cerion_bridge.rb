# Cerion CAD Bridge — SketchUp plugin
#
# Captures the active viewport + its (parallel-projection) camera, POSTs to Cerion's headless
# render API, and opens the returned photoreal render. Install: drop this file in SketchUp's
# Plugins folder, then set your API token (Extensions ▸ Cerion ▸ Set API Token). Mint a token in
# the Cerion web app (Account ▸ API tokens).
#
# This is a reference implementation of the headless bridge (app/api/headless/render). It is not
# part of the Next.js build and is not exercised by the JS test suite.

require "sketchup.rb"
require "net/http"
require "json"
require "base64"
require "uri"

module Cerion
  # Point this at your deployment.
  BASE_URL = "https://architect-loop.vercel.app"
  TOKEN_KEY = "cerion_api_token"
  PROJECT_KEY = "cerion_project_id"

  def self.token
    Sketchup.read_default("Cerion", TOKEN_KEY, nil)
  end

  def self.set_token
    t = UI.inputbox(["API token (cer_…)"], [token || ""], "Cerion API Token")
    Sketchup.write_default("Cerion", TOKEN_KEY, t[0]) if t
  end

  def self.project_id
    Sketchup.read_default("Cerion", PROJECT_KEY, nil)
  end

  def self.set_project
    p = UI.inputbox(["Project ID (uuid)"], [project_id || ""], "Cerion Project")
    Sketchup.write_default("Cerion", PROJECT_KEY, p[0]) if p
  end

  # Capture the current viewport to a PNG and base64-encode it.
  def self.capture_viewport_b64
    view = Sketchup.active_model.active_view
    tmp = File.join(Dir.tmpdir, "cerion_viewport.png")
    view.write_image(tmp, view.vpwidth, view.vpheight, false, 0.0)
    data = Base64.strict_encode64(File.binread(tmp))
    File.delete(tmp) if File.exist?(tmp)
    data
  end

  # Extract the parallel-projection camera as a plain JSON-able hash (provenance for the render).
  def self.camera_payload
    cam = Sketchup.active_model.active_view.camera
    {
      "perspective" => cam.perspective?,
      "eye"    => cam.eye.to_a,
      "target" => cam.target.to_a,
      "up"     => cam.up.to_a,
      "fov"    => (cam.perspective? ? cam.fov : nil),
      "height" => (cam.perspective? ? nil : cam.height) # parallel-projection extent
    }
  end

  def self.render
    return UI.messagebox("Set your Cerion API token first.") unless token
    return UI.messagebox("Set your Cerion project id first.") unless project_id

    prompt = UI.inputbox(["Describe the render"], ["warm dusk lighting, board-formed concrete"], "Cerion Render")
    return unless prompt

    body = {
      "projectId"      => project_id,
      "instruction"    => prompt[0],
      "sourceImageB64" => capture_viewport_b64,
      "inputKind"      => "photoreal_edit",
      "camera"         => camera_payload
    }

    uri = URI("#{BASE_URL}/api/headless/render")
    http = Net::HTTP.new(uri.host, uri.port)
    http.use_ssl = (uri.scheme == "https")
    http.read_timeout = 180

    req = Net::HTTP::Post.new(uri)
    req["Authorization"] = "Bearer #{token}"
    req["Content-Type"]  = "application/json"
    req.body = body.to_json

    res = http.request(req)
    unless res.is_a?(Net::HTTPSuccess)
      return UI.messagebox("Cerion render failed (#{res.code}): #{res.body}")
    end

    out = JSON.parse(res.body)
    UI.openURL(out["imageUrl"]) if out["imageUrl"]
  rescue => e
    UI.messagebox("Cerion error: #{e.message}")
  end

  unless file_loaded?(__FILE__)
    menu = UI.menu("Extensions").add_submenu("Cerion")
    menu.add_item("Render current view") { render }
    menu.add_item("Set API Token")       { set_token }
    menu.add_item("Set Project")         { set_project }
    file_loaded(__FILE__)
  end
end
